import { z } from "zod";
import type { LLMProvider, Message, ModelResponse, ToolSchema } from "./types";

export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-20b";
const endpoint = "https://api.groq.com/openai/v1/chat/completions";
const responseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullable().optional(),
          tool_calls: z
            .array(
              z.object({
                id: z.string(),
                function: z.object({ name: z.string(), arguments: z.string() }),
              }),
            )
            .optional(),
        }),
      }),
    )
    .min(1),
});

/** Official Groq OpenAI-compatible endpoint; server-only credentials and local tool calls. */
export class GroqProvider implements LLMProvider {
  constructor(
    private options: {
      apiKey: string;
      model?: string;
      fetchImpl?: typeof fetch;
      timeoutMs?: number;
    },
  ) {}

  async complete(messages: Message[], tools: ToolSchema[]): Promise<ModelResponse> {
    if (!this.options.apiKey)
      return { status: "not_configured", message: "Groq is not configured.", toolCalls: [] };
    const wire = messages.map((message) => ({
      role: message.role,
      content: message.content,
      ...(message.role === "tool" ? { tool_call_id: message.toolCallId } : {}),
      ...(message.toolCalls?.length
        ? {
            tool_calls: message.toolCalls.map((call) => ({
              id: call.id,
              type: "function",
              function: { name: call.name, arguments: JSON.stringify(call.arguments) },
            })),
          }
        : {}),
    }));
    const body = {
      model: this.options.model ?? DEFAULT_GROQ_MODEL,
      messages: wire,
      temperature: 0.2,
      max_completion_tokens: 512,
      ...(tools.length
        ? { tools: tools.map((t) => ({ type: "function", function: t })), tool_choice: "auto" }
        : {}),
    };
    let result: Response;
    try {
      result = await (this.options.fetchImpl ?? fetch)(endpoint, {
        method: "POST",
        headers: {
          authorization: "Bearer " + this.options.apiKey,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 7000),
      });
    } catch {
      throw new Error("Hosted AI request failed or timed out.");
    }
    if (!result.ok)
      throw new Error(
        result.status === 429
          ? "Hosted AI free-tier rate limit reached."
          : "Hosted AI provider unavailable (HTTP " + result.status + ").",
      );
    const decoded = responseSchema.safeParse(await result.json());
    if (!decoded.success) throw new Error("Hosted AI response failed schema validation.");
    const message = decoded.data.choices[0]!.message;
    const calls = [];
    for (const call of (message.tool_calls ?? []).slice(0, 2)) {
      try {
        const parsed: unknown = JSON.parse(call.function.arguments);
        const valid = z.record(z.string(), z.unknown()).safeParse(parsed);
        if (valid.success)
          calls.push({ id: call.id, name: call.function.name, arguments: valid.data });
      } catch {
        /* malformed arguments are never executed */
      }
    }
    return { status: "ok", message: message.content ?? "", toolCalls: calls };
  }
}
