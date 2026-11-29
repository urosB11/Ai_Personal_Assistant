import { randomUUID } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import { URL } from "node:url";
import WebSocket, { WebSocketServer } from "ws";
import { gatherContext, renderSystemPrompt } from "../core/context/contextManager.js";
import { extractProposalInputs } from "../core/memory/extract.js";
import { createProposal } from "../core/memory/service.js";
import type { MemoryStore } from "../core/memory/store.js";
import type { ConversationStore } from "../core/conversations/store.js";
import { matchesPairingCode } from "../core/security/pairing.js";
import { hydrateBlocks, type StructuredBlock } from "../core/structured/blocks.js";
import { parseStructuredResponse } from "../core/structured/parse.js";
import { createGeminiProvider } from "../providers/gemini.js";
import type { ProviderMessage, ProviderMessageRole } from "../providers/provider.js";

type ClientEvent =
  | { type: "authenticate"; pairingCode: string }
  | { type: "user.message"; text: string }
  | { type: "session.stop" };

type ServerEvent =
  | { type: "auth.required" }
  | { type: "authenticated" }
  | { type: "assistant.state"; state: "thinking" | "speaking" | "idle" }
  | { type: "assistant.text.delta"; text: string }
  | { type: "assistant.message"; text: string }
  | { type: "assistant.content"; blocks: StructuredBlock[] }
  | { type: "error"; code: string; message: string };

export type VoiceDeps = {
  memoryStore: MemoryStore;
  conversationStore: ConversationStore;
};

type HistoryEntry = { role: "user" | "assistant"; content: string };

const MAX_MESSAGE_LENGTH = 4_000;
const MAX_HISTORY_TURNS = 6;

// Memory extraction runs in the background of the conversation (fire and
// forget, throttled, failures swallowed) so proposals are created without
// blocking or breaking the reply.
const MEMORY_EXTRACT_ENABLED = (process.env.MEMORY_EXTRACT ?? "true").toLowerCase() !== "false";
const MEMORY_EXTRACT_MIN_INTERVAL_MS = Number(process.env.MEMORY_EXTRACT_MIN_INTERVAL_MS ?? 45_000);
const MEMORY_EXTRACT_FAILURE_COOLDOWN_MS = 5 * 60_000;
let lastExtractionAttemptAt = 0;
let extractionInFlight = false;

const provider = createGeminiProvider();

function send(socket: WebSocket, event: ServerEvent): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(event));
}

function parseClientEvent(data: WebSocket.RawData): ClientEvent | undefined {
  try {
    const parsed: unknown = JSON.parse(data.toString());
    if (!parsed || typeof parsed !== "object" || !("type" in parsed)) return undefined;
    const event = parsed as Record<string, unknown>;
    if (event.type === "authenticate" && typeof event.pairingCode === "string") {
      return { type: "authenticate", pairingCode: event.pairingCode };
    }
    if (event.type === "user.message" && typeof event.text === "string") {
      return { type: "user.message", text: event.text };
    }
    if (event.type === "session.stop") return { type: "session.stop" };
  } catch {
    return undefined;
  }
  return undefined;
}

async function answerWithGemini(
  text: string,
  systemPrompt: string,
  onDelta: (delta: string) => void,
  signal: AbortSignal,
  history: HistoryEntry[]
): Promise<string> {
  const system: ProviderMessage = { role: "system", content: systemPrompt };

  const messages: ProviderMessage[] = [
    system,
    ...history.map((m) => ({
      role: (m.role === "assistant" ? "model" : m.role) as ProviderMessageRole,
      content: m.content
    })),
    { role: "user", content: text }
  ];

  return provider.generateStream(messages, onDelta, signal);
}

/**
 * Best-effort extraction of durable facts from the current exchange.
 * Never throws: memory capture must not affect the conversation flow.
 */
async function maybeExtractMemory(
  deps: VoiceDeps,
  history: HistoryEntry[],
  sessionId: string
): Promise<void> {
  if (!MEMORY_EXTRACT_ENABLED || extractionInFlight || history.length < 2) return;
  const now = Date.now();
  if (now < lastExtractionAttemptAt) return;
  if (now - lastExtractionAttemptAt < MEMORY_EXTRACT_MIN_INTERVAL_MS) return;

  extractionInFlight = true;
  lastExtractionAttemptAt = now;
  try {
    const snapshot = history.map((entry) => ({ ...entry }));
    const inputs = await extractProposalInputs(snapshot, provider, AbortSignal.timeout(30_000));
    let created = 0;
    for (const input of inputs) {
      const outcome = await createProposal(deps.memoryStore, input, {
        type: "extraction",
        sessionId
      });
      if (outcome.status === "created") created += 1;
    }
    if (created > 0) {
      console.log(`[memory] ${created} propuesta(s) de recuerdo de la sesión ${sessionId.slice(0, 8)}`);
    }
  } catch (error) {
    console.warn(`[memory] extracción omitida: ${error instanceof Error ? error.message : error}`);
    lastExtractionAttemptAt = Date.now() + MEMORY_EXTRACT_FAILURE_COOLDOWN_MS;
  } finally {
    extractionInFlight = false;
  }
}

export function attachLocalVoiceSocket(server: Server, deps: VoiceDeps): void {
  const webSockets = new WebSocketServer({ noServer: true, maxPayload: 32_768 });

  server.on("upgrade", (request: IncomingMessage, socket, head) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname !== "/api/voice") {
      socket.destroy();
      return;
    }
    webSockets.handleUpgrade(request, socket, head, (webSocket) => {
      webSockets.emit("connection", webSocket, request);
    });
  });

  webSockets.on("connection", (socket) => {
    let authenticated = false;
    let busy = false;
    let controller: AbortController | null = null;
    const sessionId = randomUUID();
    const history: HistoryEntry[] = [];
    send(socket, { type: "auth.required" });

    socket.on("message", async (raw) => {
      const event = parseClientEvent(raw);
      if (!event) {
        send(socket, { type: "error", code: "invalid_event", message: "No entendí ese mensaje." });
        return;
      }

      if (event.type === "authenticate") {
        authenticated = matchesPairingCode(event.pairingCode);
        if (!authenticated) {
          send(socket, { type: "error", code: "pairing_failed", message: "El código de emparejamiento no coincide." });
          socket.close(1008, "Pairing failed");
          return;
        }
        send(socket, { type: "authenticated" });
        return;
      }

      if (!authenticated) {
        send(socket, { type: "error", code: "unauthorized", message: "Primero emparejá este teléfono con Pierce." });
        socket.close(1008, "Not authenticated");
        return;
      }

      if (event.type === "session.stop") {
        if (controller) {
          controller.abort();
          controller = null;
        }
        busy = false;
        send(socket, { type: "assistant.state", state: "idle" });
        return;
      }

      const text = event.text.trim();
      if (!text || text.length > MAX_MESSAGE_LENGTH) {
        send(socket, { type: "error", code: "invalid_text", message: "El mensaje está vacío o es demasiado largo." });
        return;
      }
      if (busy) {
        send(socket, { type: "error", code: "busy", message: "Estoy terminando la respuesta anterior." });
        return;
      }

      controller = new AbortController();
      busy = true;
      send(socket, { type: "assistant.state", state: "thinking" });
      try {
        // Context is selected for this specific query; the current message is
        // NOT pushed into history here — answerWithGemini appends it once, so
        // it can never be duplicated in the prompt.
        const context = gatherContext(text, { excludeSessionId: sessionId }, deps);
        const systemPrompt = renderSystemPrompt(context);

        const answer = await answerWithGemini(
          text,
          systemPrompt,
          (delta) => send(socket, { type: "assistant.text.delta", text: delta }),
          controller.signal,
          history
        );
        if (!answer) throw new Error("El modelo no devolvió una respuesta.");

        const parsed = parseStructuredResponse(answer);
        const blocks = hydrateBlocks(parsed.blocks, deps.memoryStore);
        const finalText = parsed.text || (blocks.length > 0 ? "Te preparé esto." : answer);

        history.push({ role: "user", content: text });
        history.push({ role: "assistant", content: finalText });
        trimHistory(history);
        await deps.conversationStore.append(sessionId, "user", text);
        await deps.conversationStore.append(sessionId, "assistant", finalText);

        send(socket, { type: "assistant.message", text: finalText });
        if (blocks.length > 0) {
          send(socket, { type: "assistant.content", blocks });
        }
        send(socket, { type: "assistant.state", state: "speaking" });

        void maybeExtractMemory(deps, history, sessionId);
      } catch (error) {
        if ((error as Error).name === "AbortError") {
          send(socket, { type: "assistant.state", state: "idle" });
          controller = null;
          return;
        }
        const message = error instanceof Error ? error.message : "Error inesperado del asistente.";
        send(socket, {
          type: "error",
          code: "model_unavailable",
          message: message.includes("429")
            ? "Llegué al límite diario de consultas gratuitas de Gemini. Probá más tarde o a la mañana."
            : message.includes("clave de API")
            ? "La clave de Gemini no está bien configurada en la PC."
            : message
        });
        send(socket, { type: "assistant.state", state: "idle" });
      } finally {
        busy = false;
        controller = null;
      }
    });
  });
}

function trimHistory(history: HistoryEntry[]): void {
  while (history.length > MAX_HISTORY_TURNS * 2) {
    history.shift();
  }
}
