import "dotenv/config";
import cors from "cors";
import express from "express";
import { createServer } from "node:http";
import { actionsRouter } from "./routes/actions.js";
import { briefingRouter } from "./routes/briefing.js";
import { attachLocalVoiceSocket, getLocalPairingCode, isOllamaAvailable } from "./voice/localVoice.js";

const app = express();
const port = Number(process.env.PORT ?? 8787);
const server = createServer(app);

app.use(cors({ origin: process.env.ALLOWED_ORIGIN?.split(",") ?? true }));
app.use(express.json({ limit: "1mb" }));

app.get("/health", async (_request, response) => {
  const ollamaAvailable = await isOllamaAvailable();
  response.json({
    status: "ok",
    service: "pierce-orchestrator",
    voice: { transport: "websocket", ollamaAvailable, model: process.env.OLLAMA_MODEL ?? "qwen3:4b" }
  });
});
app.use("/api/briefings", briefingRouter);
app.use("/api/actions", actionsRouter);

attachLocalVoiceSocket(server);
server.listen(port, "0.0.0.0", () => {
  console.log(`Pierce orchestrator listening on http://0.0.0.0:${port}`);
  console.log(`Teléfono en la misma red · código de emparejamiento: ${getLocalPairingCode()}`);
  console.log(`Ollama model: ${process.env.OLLAMA_MODEL ?? "qwen3:4b"} · URL: ${process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434"}`);
});

