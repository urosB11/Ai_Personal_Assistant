import { z } from "zod";
import type { LLMProvider, ProviderMessage, ProviderMessageRole } from "./provider.js";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODELS = (() => {
  const configured = (process.env.GEMINI_MODELS ?? "gemini-3.5-flash-lite,gemini-3.6-flash,gemini-3.8-flash")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  return configured.length > 0 ? configured : ["gemini-3.5-flash-lite"];
})();
const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";

/** Shape of one SSE payload from `streamGenerateContent`. */
const GeminiChunkSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({
            parts: z
              .array(z.object({ text: z.string().optional(), thought: z.boolean().optional() }))
              .optional()
          })
          .optional()
      })
    )
    .optional(),
  error: z
    .object({
      code: z.number().optional(),
      message: z.string().optional()
    })
    .optional()
});

export const ACTIVE_MODEL = GEMINI_MODELS[0] ?? "gemini-3.5-flash-lite";

/** Config check used by /health; the server boots without a key. */
export function isGeminiConfigured(): boolean {
  return Boolean(GEMINI_API_KEY);
}

// Validation of the API key happens at call time, not at import time, so the
// service can start (and serve memory, briefing and weather) without Gemini.

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headers: Headers): number | null {
  const raw = headers.get("retry-after");
  if (!raw) return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) ? seconds * 1000 : null;
}

function geminiRole(role: ProviderMessageRole): "user" | "model" {
  return role === "model" ? "model" : "user";
}

function extractDataPayload(block: string): string | null {
  const lines = block.split("\n");
  let payload = "";
  for (const line of lines) {
    if (line.startsWith("data: ")) {
      payload += (payload ? "\n" : "") + line.slice(6);
    }
  }
  return payload || null;
}

/** Status code and body text captured when a model call fails in a retriable way or exhausts retries. */
export class ModelHttpError extends Error {
  status: number;
  // eslint-disable-next-line constructor-super
  constructor(status: number, message: string) {
    super(message);
    this.name = "ModelHttpError";
    this.status = status;
  }
}

async function streamOneModel(
  model: string,
  messages: ProviderMessage[],
  onDelta: (delta: string) => void,
  signal: AbortSignal
): Promise<string> {
  if (!GEMINI_API_KEY) {
    throw new Error("Falta la clave de API de Gemini (GEMINI_API_KEY) en backend/.env.");
  }
  const system = messages.find((m) => m.role === "system")?.content ?? "";
  const contents = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: geminiRole(m.role),
      parts: [{ text: m.content }]
    }));

  const body = JSON.stringify({
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents,
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 2048
    }
  });

  const url = `${GEMINI_BASE}/models/${model}:streamGenerateContent?alt=sse&key=${GEMINI_API_KEY}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    signal
  });

  if (response.status === 429) {
    throw new ModelHttpError(429, `HTTP 429 (cuota agotada)`);
  }
  if (response.status === 503) {
    throw new ModelHttpError(503, `HTTP 503 (modelo saturado)`);
  }
  if (response.status === 401 || response.status === 403) {
    const text = await response.text().catch(() => "");
    throw new Error(
      `Gemini rechazó la clave de API (HTTP ${response.status}). Revisá GEMINI_API_KEY en backend/.env.${text ? ` Detalle: ${text.slice(0, 120)}` : ""}`
    );
  }
  if (!response.ok || !response.body) {
    const text = await response.text().catch(() => "");
    throw new Error(`Gemini respondió con HTTP ${response.status}: ${text.slice(0, 200)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completeText = "";

  /** Extracts and emits the text of one complete SSE event. */
  const processEvent = (block: string): void => {
    const payload = extractDataPayload(block);
    if (!payload || payload === "[DONE]") return;

    let json: unknown;
    try {
      json = JSON.parse(payload);
    } catch {
      return; // malformed event: skip instead of failing the answer
    }
    const parsed = GeminiChunkSchema.safeParse(json);
    if (!parsed.success) return;

    if (parsed.data.error) {
      throw new ModelHttpError(
        parsed.data.error.code ?? 500,
        parsed.data.error.message ?? "Error de Gemini."
      );
    }

    for (const candidate of parsed.data.candidates ?? []) {
      for (const part of candidate.content?.parts ?? []) {
        if (part.thought) continue; // never surface reasoning tokens
        const delta = part.text ?? "";
        if (delta) {
          completeText += delta;
          onDelta(delta);
        }
      }
    }
  };

  while (true) {
    if (signal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });

    // SSE events are separated by LF or CRLF depending on the server;
    // normalize before splitting so no event is ever merged into the next one.
    if (buffer.includes("\r")) {
      buffer = buffer.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    }

    let separator = buffer.indexOf("\n\n");
    while (separator >= 0) {
      const event = buffer.slice(0, separator);
      buffer = buffer.slice(separator + 2);
      processEvent(event);
      separator = buffer.indexOf("\n\n");
    }

    if (done) break;
  }

  // Trailing event without a closing separator.
  if (buffer.trim()) processEvent(buffer);

  return completeText.trim();
}

export function createGeminiProvider(): LLMProvider {
  return {
    async generateStream(messages, onDelta, signal) {
      const tried: Array<string> = [];
      let lastError: Error | null = null;

      for (const model of GEMINI_MODELS) {
        if (signal.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        tried.push(model);
        let emittedChars = 0;
        try {
          const text = await streamOneModel(
            model,
            messages,
            (delta) => {
              emittedChars += delta.length;
              onDelta(delta);
            },
            signal
          );
          if (!text) {
            throw new Error("El modelo no devolvió una respuesta.");
          }
          return text;
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") throw error;
          const e = error as Error;
          // Retriable overload cases: try next model
          const retriable =
            e instanceof ModelHttpError &&
            (e.status === 503 || e.status === 429 || (e.status >= 500 && e.status < 600));
          lastError = e;
          if (!retriable) {
            // Hard errors (auth, bad request, etc.) should not silently fall through to the next model
            throw e;
          }
          if (emittedChars > 0) {
            // Partial text was already streamed to the client: retrying with
            // another model would duplicate the answer, so surface the error.
            throw new Error(
              `El modelo ${model} interrumpió la respuesta a mitad de camino. Probá de nuevo.`
            );
          }
          // Fall through to next model
        }
      }

      // All models exhausted
      const triedLabels = tried.join(" → ");
      throw new Error(
        `Todos los modelos de Gemini están saturados o sin cuota (${triedLabels}). Probá de nuevo en unos minutos.`
      );
    }
  };
}
