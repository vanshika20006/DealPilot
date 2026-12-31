import { z } from "zod";
import { stripThinkingBlocks } from "./schemas";
import type {
  LLMProvider,
  Message,
  ModelResponse,
  OllamaHealth,
  OllamaWarmUpResult,
  ToolSchema,
} from "./types";

export const DEFAULT_OLLAMA_BASE_URL = "http://127.0.0.1:11434";
export const DEFAULT_OLLAMA_MODEL = "qwen3:4b";
// Tuned for RTX 3050 6 GB VRAM: Qwen3:4b Q4_K_M weights (~2.5 GB) + 4K KV cache (~3.18 GB total VRAM).
export const DEFAULT_OLLAMA_NUM_CTX = 4096;
// Observed RTX 3050 first prompt eval took ~84.9s; 120s leaves safe headroom while still bounded.
export const DEFAULT_OLLAMA_CHAT_TIMEOUT_MS = 120_000;
export const DEFAULT_OLLAMA_WARMUP_TIMEOUT_MS = 240_000;
export const DEFAULT_OLLAMA_KEEP_ALIVE = "10m";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

// Single-flight lock prevents duplicate concurrent CUDA loads of the same model.
const inFlightWarmUps = new Map<string, Promise<OllamaWarmUpResult>>();

/**
 * Strictly restricts the Ollama endpoint to HTTP loopback addresses so server requests
 * can never be redirected to external hosts (SSRF protection).
 */
export function validateLoopbackUrl(raw: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new Error("Ollama URL is invalid. Expected http://127.0.0.1:11434");
  }
  if (parsed.protocol !== "http:") {
    throw new Error("Ollama loopback adapter only permits http:// URLs.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Credentials are not allowed in the Ollama URL.");
  }
  if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      `Blocked non-loopback Ollama host "${parsed.hostname}". Only 127.0.0.1, localhost, or [::1] are permitted.`,
    );
  }
  if (parsed.search || parsed.hash) {
    throw new Error("Query parameters and fragments are not permitted in the Ollama URL.");
  }
  return new URL(parsed.origin);
}

const tagsResponseSchema = z.object({
  models: z
    .array(
      z.object({
        name: z.string(),
        size: z.number().finite().nonnegative().optional(),
        details: z
          .object({
            parameter_size: z.string().optional(),
          })
          .optional(),
      }),
    )
    .default([]),
});

const psResponseSchema = z.object({
  models: z
    .array(
      z.object({
        name: z.string(),
        model: z.string().optional(),
        size: z.number().finite().nonnegative().optional(),
        size_vram: z.number().finite().nonnegative().optional(),
        context_length: z.number().finite().nonnegative().optional(),
        expires_at: z.string().optional(),
      }),
    )
    .default([]),
});

const ollamaToolCallSchema = z.object({
  function: z.object({
    name: z.string().min(1),
    arguments: z.union([z.record(z.string(), z.unknown()), z.string()]).default({}),
  }),
});

const chatResponseSchema = z.object({
  model: z.string().optional(),
  message: z.object({
    role: z.string(),
    content: z.string().default(""),
    tool_calls: z.array(ollamaToolCallSchema).optional(),
  }),
  done: z.boolean().optional(),
  done_reason: z.string().optional(),
});

export interface OllamaProviderOptions {
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  numCtx?: number;
  keepAlive?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

function modelMatches(candidate: string, target: string): boolean {
  const c = candidate.toLowerCase();
  const t = target.toLowerCase();
  const tLatest = t.includes(":") ? t : `${t}:latest`;
  return c === t || c === tLatest;
}

export class OllamaProvider implements LLMProvider {
  readonly baseUrl: string;
  readonly model: string;
  readonly timeoutMs: number;
  readonly numCtx: number;
  readonly keepAlive: string;
  private readonly fetchImpl: typeof fetch;
  private readonly externalSignal: AbortSignal | undefined;

  constructor(options: OllamaProviderOptions = {}) {
    const validated = validateLoopbackUrl(
      options.baseUrl ?? readEnv("OLLAMA_BASE_URL") ?? DEFAULT_OLLAMA_BASE_URL,
    );
    this.baseUrl = validated.origin;
    this.model = (options.model ?? readEnv("OLLAMA_MODEL") ?? DEFAULT_OLLAMA_MODEL).trim();
    if (!this.model || !/^[a-zA-Z0-9._:/-]+$/.test(this.model)) {
      throw new Error(`Invalid Ollama model identifier "${this.model}".`);
    }
    this.timeoutMs = options.timeoutMs ?? DEFAULT_OLLAMA_CHAT_TIMEOUT_MS;
    this.numCtx = options.numCtx ?? DEFAULT_OLLAMA_NUM_CTX;
    this.keepAlive = options.keepAlive ?? DEFAULT_OLLAMA_KEEP_ALIVE;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.externalSignal = options.signal;
  }

  private buildSignal(timeoutMs: number): AbortSignal {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    if (!this.externalSignal) return timeoutSignal;
    if (typeof AbortSignal.any === "function") {
      return AbortSignal.any([timeoutSignal, this.externalSignal]);
    }
    return timeoutSignal;
  }

  /** Lightweight read-only query against GET /api/ps (never triggers a model load). */
  async getRunningModel(timeoutMs = 2000): Promise<{
    loadedInVram: boolean;
    vramBytes: number | null;
    contextLength: number | null;
    expiresAt: string | null;
  }> {
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/api/ps`, {
        method: "GET",
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        return { loadedInVram: false, vramBytes: null, contextLength: null, expiresAt: null };
      }
      const parsed = psResponseSchema.safeParse(await response.json());
      if (!parsed.success) {
        return { loadedInVram: false, vramBytes: null, contextLength: null, expiresAt: null };
      }
      const match = parsed.data.models.find(
        (m) => modelMatches(m.name, this.model) || (m.model && modelMatches(m.model, this.model)),
      );
      if (!match) {
        return { loadedInVram: false, vramBytes: null, contextLength: null, expiresAt: null };
      }
      return {
        loadedInVram: (match.size_vram ?? match.size ?? 0) > 0,
        vramBytes: match.size_vram ?? match.size ?? null,
        contextLength: match.context_length ?? null,
        expiresAt: match.expires_at ?? null,
      };
    } catch {
      return { loadedInVram: false, vramBytes: null, contextLength: null, expiresAt: null };
    }
  }

  /** Checks official GET /api/tags and GET /api/ps without installing or loading anything. */
  async healthCheck(timeoutMs = 2500): Promise<OllamaHealth> {
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      const [tagsRes, running] = await Promise.all([
        this.fetchImpl(`${this.baseUrl}/api/tags`, {
          method: "GET",
          headers: { accept: "application/json" },
          signal,
        }),
        this.getRunningModel(timeoutMs),
      ]);
      if (!tagsRes.ok) {
        return {
          connected: false,
          status: "error",
          baseUrl: this.baseUrl,
          configuredModel: this.model,
          installedModels: [],
          modelAvailable: false,
          loadedInVram: false,
          vramBytes: null,
          contextLength: null,
          expiresAt: null,
          message: `Ollama responded with HTTP ${tagsRes.status}.`,
        };
      }
      const parsed = tagsResponseSchema.safeParse(await tagsRes.json());
      if (!parsed.success) {
        return {
          connected: false,
          status: "error",
          baseUrl: this.baseUrl,
          configuredModel: this.model,
          installedModels: [],
          modelAvailable: false,
          loadedInVram: false,
          vramBytes: null,
          contextLength: null,
          expiresAt: null,
          message: "Received an unexpected response from Ollama /api/tags.",
        };
      }
      const installedModels = parsed.data.models.map((m) => ({
        name: m.name,
        sizeBytes: m.size ?? null,
        parameterSize: m.details?.parameter_size ?? null,
      }));
      const modelAvailable = installedModels.some((m) => modelMatches(m.name, this.model));
      if (!modelAvailable) {
        return {
          connected: true,
          status: "model_missing",
          baseUrl: this.baseUrl,
          configuredModel: this.model,
          installedModels,
          modelAvailable: false,
          loadedInVram: false,
          vramBytes: null,
          contextLength: null,
          expiresAt: null,
          message: `Ollama is running, but "${this.model}" is not pulled yet. Run: ollama pull ${this.model}`,
        };
      }
      return {
        connected: true,
        status: "connected",
        baseUrl: this.baseUrl,
        configuredModel: this.model,
        installedModels,
        modelAvailable: true,
        loadedInVram: running.loadedInVram,
        vramBytes: running.vramBytes,
        contextLength: running.contextLength,
        expiresAt: running.expiresAt,
        message: running.loadedInVram
          ? `Connected and warm: ${this.model} is loaded in VRAM (${running.vramBytes ? (running.vramBytes / 1e9).toFixed(2) + " GB" : "active"}).`
          : `Connected (cold): ${this.model} is installed but not loaded yet. Warm up once before first query.`,
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Connection refused";
      return {
        connected: false,
        status: "disconnected",
        baseUrl: this.baseUrl,
        configuredModel: this.model,
        installedModels: [],
        modelAvailable: false,
        loadedInVram: false,
        vramBytes: null,
        contextLength: null,
        expiresAt: null,
        message:
          msg.includes("abort") || msg.includes("timeout")
            ? `Timed out contacting local Ollama at ${this.baseUrl}.`
            : `Local Ollama is not reachable at ${this.baseUrl}. Start Ollama locally or use deterministic demo mode.`,
      };
    }
  }

  /**
   * Bounded single-flight warm-up via official POST /api/generate with empty prompt.
   * Avoids starting duplicate concurrent CUDA model loads on 6 GB GPUs.
   */
  async warmUp(timeoutMs = DEFAULT_OLLAMA_WARMUP_TIMEOUT_MS): Promise<OllamaWarmUpResult> {
    const key = `${this.baseUrl}|${this.model}`;
    const existing = inFlightWarmUps.get(key);
    if (existing) return existing;

    const promise = (async (): Promise<OllamaWarmUpResult> => {
      const start = performance.now();
      const already = await this.getRunningModel(1500);
      if (already.loadedInVram) {
        return {
          ok: true,
          model: this.model,
          loadedInVram: true,
          durationMs: Math.max(0, performance.now() - start),
          expiresAt: already.expiresAt,
          message: `${this.model} is already loaded in VRAM.`,
        };
      }

      try {
        const res = await this.fetchImpl(`${this.baseUrl}/api/generate`, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({
            model: this.model,
            prompt: "",
            stream: false,
            keep_alive: this.keepAlive,
            options: { num_ctx: this.numCtx },
          }),
          signal: this.buildSignal(timeoutMs),
        });
        if (!res.ok) {
          return {
            ok: false,
            model: this.model,
            loadedInVram: false,
            durationMs: Math.max(0, performance.now() - start),
            expiresAt: null,
            message: `Warm-up failed with HTTP ${res.status}.`,
          };
        }
        await res.text();
        const after = await this.getRunningModel(2000);
        return {
          ok: true,
          model: this.model,
          loadedInVram: after.loadedInVram,
          durationMs: Math.max(0, performance.now() - start),
          expiresAt: after.expiresAt,
          message: after.loadedInVram
            ? `${this.model} warmed up in ${((performance.now() - start) / 1000).toFixed(1)}s and pinned in VRAM (${this.keepAlive}).`
            : `Warm-up completed in ${((performance.now() - start) / 1000).toFixed(1)}s.`,
        };
      } catch (error) {
        const raw = error instanceof Error ? error.message : "Warm-up error";
        return {
          ok: false,
          model: this.model,
          loadedInVram: false,
          durationMs: Math.max(0, performance.now() - start),
          expiresAt: null,
          message:
            raw.includes("abort") || raw.includes("timeout")
              ? `Warm-up timed out after ${Math.round(timeoutMs / 1000)}s. Ensure Ollama has GPU/disk headroom and retry.`
              : `Warm-up failed: ${raw}`,
        };
      } finally {
        inFlightWarmUps.delete(key);
      }
    })();

    inFlightWarmUps.set(key, promise);
    return promise;
  }

  /**
   * Calls official POST /api/chat with tool definitions and `think: false` so Qwen3 skips
   * private chain-of-thought tokens and responds faster on a 6 GB GPU.
   */
  async complete(messages: Message[], tools: ToolSchema[]): Promise<ModelResponse> {
    const signal = this.buildSignal(this.timeoutMs);
    const ollamaMessages = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));
    const ollamaTools = tools.map((t) => ({
      type: "function" as const,
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      },
    }));

    const payload = {
      model: this.model,
      messages: ollamaMessages,
      tools: ollamaTools,
      stream: false,
      think: false,
      keep_alive: this.keepAlive,
      options: {
        temperature: 0,
        num_ctx: this.numCtx,
      },
    };

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(payload),
        signal,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Network error";
      if (this.externalSignal?.aborted) {
        throw new Error("Request cancelled by user.");
      }
      if (msg.includes("abort") || msg.includes("timeout")) {
        throw new Error(
          `Ollama timed out after ${Math.round(this.timeoutMs / 1000)}s (cold CUDA load may still be finishing — try warming up first).`,
        );
      }
      throw new Error(`Could not connect to local Ollama at ${this.baseUrl}.`);
    }

    if (!response.ok) {
      throw new Error(`Ollama /api/chat returned HTTP ${response.status}.`);
    }

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch {
      throw new Error("Ollama returned malformed JSON.");
    }

    const parsed = chatResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new Error("Ollama /api/chat response did not match the expected schema.");
    }

    const toolCalls = (parsed.data.message.tool_calls ?? []).map((call, index) => {
      let args: Record<string, unknown>;
      if (typeof call.function.arguments === "string") {
        let parsedArgs: unknown;
        try {
          parsedArgs = JSON.parse(call.function.arguments);
        } catch {
          throw new Error(`Malformed JSON arguments for tool "${call.function.name}".`);
        }
        if (!parsedArgs || typeof parsedArgs !== "object" || Array.isArray(parsedArgs)) {
          throw new Error(`Tool "${call.function.name}" arguments must be a JSON object.`);
        }
        args = parsedArgs as Record<string, unknown>;
      } else {
        args = call.function.arguments;
      }
      return {
        id: `${call.function.name}-${index}`,
        name: call.function.name,
        arguments: args,
      };
    });

    return {
      status: "ok",
      message: stripThinkingBlocks(parsed.data.message.content),
      toolCalls,
    };
  }
}

function readEnv(key: string): string | undefined {
  if (typeof process !== "undefined" && process.env && key in process.env) {
    const val = process.env[key];
    return typeof val === "string" && val.trim() ? val.trim() : undefined;
  }
  return undefined;
}
