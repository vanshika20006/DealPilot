import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { defaultConstraints, runAgent } from "./engine";
import { demoProvider } from "./data";
import { runToolCallingAgent } from "./agent";
import { runLiveShoppingAgent } from "./live-agent";
import { HOSTED_DEMO, HOSTED_DEMO_MESSAGE } from "./deployment";
import type {
  AgentExecutionResult,
  LiveProviderStatus,
  OllamaHealth,
  OllamaWarmUpResult,
} from "./types";

const runInputSchema = z.object({
  query: z.string().min(1).max(500),
  payment: z.string().min(1).max(40).default("Any payment"),
  mode: z.enum(["demo", "agent", "live", "live-agent"]).default("demo"),
  model: z
    .string()
    .regex(/^[a-zA-Z0-9._:/-]+$/)
    .max(80)
    .optional(),
});

const healthInputSchema = z
  .object({
    model: z
      .string()
      .regex(/^[a-zA-Z0-9._:/-]+$/)
      .max(80)
      .optional(),
  })
  .optional();

/** Server-only loopback health check against official Ollama GET /api/tags and GET /api/ps. */
export const checkOllamaHealthFn = createServerFn({ method: "GET" })
  .validator((input: unknown) => healthInputSchema.parse(input))
  .handler(async ({ data }): Promise<OllamaHealth> => {
    if (HOSTED_DEMO) {
      return {
        connected: false,
        status: "disconnected",
        baseUrl: "local-only",
        configuredModel: "qwen3:4b",
        installedModels: [],
        modelAvailable: false,
        loadedInVram: false,
        vramBytes: null,
        contextLength: null,
        expiresAt: null,
        message: HOSTED_DEMO_MESSAGE,
      };
    }
    const { OllamaProvider } = await import("./ollama.server");
    try {
      const provider = new OllamaProvider(data?.model ? { model: data.model } : {});
      return await provider.healthCheck();
    } catch (error) {
      return {
        connected: false,
        status: "error",
        baseUrl: "http://127.0.0.1:11434",
        configuredModel: data?.model ?? "qwen3:4b",
        installedModels: [],
        modelAvailable: false,
        loadedInVram: false,
        vramBytes: null,
        contextLength: null,
        expiresAt: null,
        message: error instanceof Error ? error.message : "Invalid Ollama configuration.",
      };
    }
  });

/** Server-only bounded single-flight warm-up via official Ollama POST /api/generate. */
export const warmUpOllamaFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => healthInputSchema.parse(input))
  .handler(async ({ data }): Promise<OllamaWarmUpResult> => {
    if (HOSTED_DEMO) {
      return {
        ok: false,
        model: "qwen3:4b",
        loadedInVram: false,
        durationMs: 0,
        expiresAt: null,
        message: HOSTED_DEMO_MESSAGE,
      };
    }
    const { OllamaProvider } = await import("./ollama.server");
    try {
      const provider = new OllamaProvider(data?.model ? { model: data.model } : {});
      return await provider.warmUp();
    } catch (error) {
      return {
        ok: false,
        model: data?.model ?? "qwen3:4b",
        loadedInVram: false,
        durationMs: 0,
        expiresAt: null,
        message: error instanceof Error ? error.message : "Warm-up failed.",
      };
    }
  });

/** Public capability booleans, never credentials or secret values. */
export const getHostedCapabilitiesFn = createServerFn({ method: "GET" }).handler(async () => {
  if (!HOSTED_DEMO) return { live: false, model: false, modelName: null };
  const { hostedCapabilities } = await import("./hosted.server");
  return hostedCapabilities();
});

/** Server-only check for live India/INR provider env presence (never returns secrets). */
export const checkLiveProviderStatusFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<LiveProviderStatus> => {
    if (HOSTED_DEMO) {
      const { hostedLiveStatus } = await import("./hosted.server");
      return hostedLiveStatus();
    }
    const { getLiveProviderStatus } = await import("./live-provider.server");
    return getLiveProviderStatus();
  },
);

/**
 * Server-only execution gateway supporting:
 * - "demo": deterministic tool pipeline on simulated catalog fixtures
 * - "agent": bounded Ollama tool-calling loop with strict validation & deterministic fallback
 * - "live": direct official SerpApi India/INR search with unverified provenance & honest fallback
 * - "live-agent": local Ollama interprets query & calls allowlisted searchLiveShoppingIndia (max 1 call)
 */
export const runAgentServerFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => runInputSchema.parse(input))
  .handler(async ({ data }): Promise<AgentExecutionResult> => {
    const start = performance.now();
    const constraints = { ...defaultConstraints, payment: data.payment };

    if (HOSTED_DEMO && data.mode !== "demo") {
      const { runHostedShopping } = await import("./hosted.server");
      return runHostedShopping(data.query, data.mode, constraints);
    }

    if (data.mode === "demo") {
      const run = await runAgent(data.query, constraints, demoProvider);
      return {
        run,
        meta: {
          requestedMode: data.mode,
          engineUsed: data.mode === "demo" ? "deterministic" : "deterministic-fallback",
          model: null,
          fallbackReason: data.mode === "demo" ? null : HOSTED_DEMO_MESSAGE,
          iterations: 0,
          toolCallsCount: run.trace.length,
          rejectedToolCalls: 0,
          promptInjectionFlags: [],
          warnings: data.mode === "demo" ? [] : [HOSTED_DEMO_MESSAGE],
          modelNote: null,
          modelNoteVerified: true,
          totalElapsedMs: performance.now() - start,
        },
      };
    }

    if (data.mode === "live") {
      const { searchLiveShoppingIndia } = await import("./live-provider.server");
      const live = await searchLiveShoppingIndia(data.query);
      if (live.listings.length > 0 && !live.error) {
        return {
          run: {
            constraints,
            clarification: null,
            results: [],
            rejected: [],
            trace: [
              {
                tool: "liveSearch.india",
                detail: `${live.listings.length} unverified live INR listings returned from ${live.status.providerLabel}`,
                elapsed: performance.now() - start,
              },
            ],
            elapsed: performance.now() - start,
          },
          meta: {
            requestedMode: "live",
            engineUsed: "live-api",
            model: null,
            fallbackReason: null,
            iterations: 1,
            toolCallsCount: 1,
            rejectedToolCalls: 0,
            promptInjectionFlags: [],
            warnings: [
              "Live search results are unverified snippets: stock, exact variant, shipping, and coupon eligibility are NOT guaranteed.",
            ],
            modelNote: null,
            modelNoteVerified: true,
            totalElapsedMs: performance.now() - start,
          },
          liveListings: live.listings,
          liveStatus: live.status,
        };
      }

      const fallbackRun = await runAgent(data.query, constraints, demoProvider);
      const reason = live.error ?? live.status.message;
      return {
        run: fallbackRun,
        meta: {
          requestedMode: "live",
          engineUsed: "deterministic-fallback",
          model: null,
          fallbackReason: reason,
          iterations: 0,
          toolCallsCount: fallbackRun.trace.length,
          rejectedToolCalls: 0,
          promptInjectionFlags: [],
          warnings: [`Live mode unavailable (${reason}). Showing simulated demo fixtures instead.`],
          modelNote: null,
          modelNoteVerified: true,
          totalElapsedMs: performance.now() - start,
        },
        liveListings: [],
        liveStatus: live.status,
      };
    }

    if (data.mode === "live-agent") {
      const { OllamaProvider } = await import("./ollama.server");
      const { searchLiveShoppingIndia } = await import("./live-provider.server");
      try {
        const llm = new OllamaProvider(data.model ? { model: data.model } : {});
        const health = await llm.healthCheck(2000);
        if (!health.connected || !health.modelAvailable) {
          const direct = await searchLiveShoppingIndia(data.query);
          if (direct.listings.length > 0 && !direct.error) {
            return {
              run: {
                constraints,
                clarification: null,
                results: [],
                rejected: [],
                trace: [
                  {
                    tool: "liveSearch.india",
                    detail: `Ollama unavailable; direct search returned ${direct.listings.length} unverified listings`,
                    elapsed: performance.now() - start,
                  },
                ],
                elapsed: performance.now() - start,
              },
              meta: {
                requestedMode: "live-agent",
                engineUsed: "live-api",
                model: llm.model,
                fallbackReason: health.message,
                iterations: 0,
                toolCallsCount: 1,
                rejectedToolCalls: 0,
                promptInjectionFlags: [],
                warnings: [
                  `Local Ollama unavailable (${health.message}). Ran direct live search instead.`,
                  "Live search results are unverified snippets: stock, exact variant, shipping, and coupon eligibility are NOT guaranteed.",
                ],
                modelNote: null,
                modelNoteVerified: true,
                totalElapsedMs: performance.now() - start,
              },
              liveListings: direct.listings,
              liveStatus: direct.status,
            };
          }
          const detRun = await runAgent(data.query, constraints, demoProvider);
          return {
            run: detRun,
            meta: {
              requestedMode: "live-agent",
              engineUsed: "deterministic-fallback",
              model: llm.model,
              fallbackReason: `${health.message} | ${direct.error ?? direct.status.message}`,
              iterations: 0,
              toolCallsCount: detRun.trace.length,
              rejectedToolCalls: 0,
              promptInjectionFlags: [],
              warnings: [
                "Neither local Ollama nor live search was available; showing demo fixtures.",
              ],
              modelNote: null,
              modelNoteVerified: true,
              totalElapsedMs: performance.now() - start,
            },
            liveListings: [],
            liveStatus: direct.status,
          };
        }

        return await runLiveShoppingAgent(data.query, {
          llm,
          modelName: llm.model,
          constraints,
          searchLive: (q) => searchLiveShoppingIndia(q),
        });
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Live agent failed.";
        const detRun = await runAgent(data.query, constraints, demoProvider);
        return {
          run: detRun,
          meta: {
            requestedMode: "live-agent",
            engineUsed: "deterministic-fallback",
            model: data.model ?? "qwen3:4b",
            fallbackReason: reason,
            iterations: 0,
            toolCallsCount: detRun.trace.length,
            rejectedToolCalls: 0,
            promptInjectionFlags: [],
            warnings: [`Live agent fallback triggered: ${reason}`],
            modelNote: null,
            modelNoteVerified: true,
            totalElapsedMs: performance.now() - start,
          },
        };
      }
    }

    // mode === "agent": local loopback Ollama with Qwen3:4b + strict deterministic validation.
    const { OllamaProvider } = await import("./ollama.server");
    try {
      const llm = new OllamaProvider(data.model ? { model: data.model } : {});
      const health = await llm.healthCheck(2000);
      if (!health.connected || !health.modelAvailable) {
        const detRun = await runAgent(data.query, constraints, demoProvider);
        return {
          run: detRun,
          meta: {
            requestedMode: "agent",
            engineUsed: "deterministic-fallback",
            model: llm.model,
            fallbackReason: health.message,
            iterations: 0,
            toolCallsCount: detRun.trace.length,
            rejectedToolCalls: 0,
            promptInjectionFlags: [],
            warnings: [`Local Ollama unavailable (${health.message}). Ran deterministic fallback.`],
            modelNote: null,
            modelNoteVerified: true,
            totalElapsedMs: performance.now() - start,
          },
        };
      }
      return await runToolCallingAgent(data.query, {
        llm,
        modelName: llm.model,
        provider: demoProvider,
        previousConstraints: constraints,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Local Ollama execution failed.";
      const detRun = await runAgent(data.query, constraints, demoProvider);
      return {
        run: detRun,
        meta: {
          requestedMode: "agent",
          engineUsed: "deterministic-fallback",
          model: data.model ?? "qwen3:4b",
          fallbackReason: reason,
          iterations: 0,
          toolCallsCount: detRun.trace.length,
          rejectedToolCalls: 0,
          promptInjectionFlags: [],
          warnings: [`Ollama fallback triggered: ${reason}`],
          modelNote: null,
          modelNoteVerified: true,
          totalElapsedMs: performance.now() - start,
        },
      };
    }
  });
