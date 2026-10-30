import { randomInt, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import { URL } from "node:url";
import WebSocket, { WebSocketServer } from "ws";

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
  | { type: "error"; code: string; message: string };

const MAX_MESSAGE_LENGTH = 4_000;
const MAX_HISTORY_TURNS = 6;
const MODEL = process.env.OLLAMA_MODEL ?? "qwen3:4b";
const OLLAMA_URL = (process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434").replace(/\/$/, "");
const PAIRING_CODE = process.env.PIERCE_PAIRING_CODE ?? randomInt(100_000, 1_000_000).toString();

function send(socket: WebSocket, event: ServerEvent): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(event));
}

function matchesPairingCode(candidate: string): boolean {
  const expected = Buffer.from(PAIRING_CODE);
  const provided = Buffer.from(candidate);
  return expected.length === provided.length && timingSafeEqual(expected, provided);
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

async function answerWithOllama(
  text: string,
  onDelta: (delta: string) => void,
  signal?: AbortSignal,
  history: Array<{ role: "user" | "assistant"; content: string }> = []
): Promise<string> {
  const messages = [
    {
      role: "system",
      content: "Sos Pierce, un asistente personal en español rioplatense. Respondé con claridad y brevedad. Todavía no tenés conectadas agenda, tareas, clima ni Notion: no inventes datos ni afirmes que realizaste acciones. Si te piden una acción externa, explicá que esa herramienta aún no está conectada."
    },
    ...history,
    { role: "user", content: text }
  ];
  const response = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      stream: true,
      messages
    }),
    signal: signal ?? AbortSignal.timeout(120_000)
  });

  if (!response.ok || !response.body) {
    throw new Error(`Ollama respondió con HTTP ${response.status}.`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completeText = "";

  while (true) {
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const rows = buffer.split("\n");
    buffer = rows.pop() ?? "";

    for (const row of rows) {
      if (!row.trim()) continue;
      const chunk = JSON.parse(row) as { message?: { content?: string }; done?: boolean; error?: string };
      if (chunk.error) throw new Error(chunk.error);
      const delta = chunk.message?.content ?? "";
      if (delta) {
        completeText += delta;
        onDelta(delta);
      }
    }
    if (done) break;
  }

  if (buffer.trim()) {
    const chunk = JSON.parse(buffer) as { message?: { content?: string }; error?: string };
    if (chunk.error) throw new Error(chunk.error);
    const delta = chunk.message?.content ?? "";
    if (delta) {
      completeText += delta;
      onDelta(delta);
    }
  }
  return completeText.trim();
}

export async function isOllamaAvailable(): Promise<boolean> {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(1_500) });
    if (!response.ok) return false;
    const payload = await response.json() as { models?: Array<{ name: string }> };
    return payload.models?.some((model) => model.name === MODEL || model.name.startsWith(`${MODEL}:`)) ?? false;
  } catch {
    return false;
  }
}

export function attachLocalVoiceSocket(server: Server): void {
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
    const history: Array<{ role: "user" | "assistant"; content: string }> = [];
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
        history.push({ role: "user", content: text });
        const answer = await answerWithOllama(text, (delta) => send(socket, { type: "assistant.text.delta", text: delta }), controller.signal, history);
        if (!answer) throw new Error("El modelo no devolvió una respuesta.");
        history.push({ role: "assistant", content: answer });
        trimHistory(history);
        send(socket, { type: "assistant.message", text: answer });
        send(socket, { type: "assistant.state", state: "speaking" });
      } catch (error) {
        if ((error as Error).name === "AbortError") {
          send(socket, { type: "assistant.state", state: "idle" });
          controller = null;
          return;
        }
        const message = error instanceof Error ? error.message : "Error inesperado del modelo local.";
        send(socket, {
          type: "error",
          code: "local_model_unavailable",
          message: message.includes("fetch failed") || message.includes("ECONNREFUSED")
            ? "No encuentro Ollama en la PC. Abrilo e instalá el modelo configurado."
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

function trimHistory(history: Array<{ role: "user" | "assistant"; content: string }>): void {
  while (history.length > MAX_HISTORY_TURNS * 2) {
    history.shift();
  }
}

export function getLocalPairingCode(): string {
  return PAIRING_CODE;
}
