import "dotenv/config";
import cors from "cors";
import express from "express";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { briefingRouter } from "./routes/briefing.js";
import { actionsRouter } from "./routes/actions.js";
import { weatherRouter } from "./routes/weather.js";
import { ConversationStore } from "./core/conversations/store.js";
import { createMemoryRouter } from "./core/memory/router.js";
import { MemoryStore } from "./core/memory/store.js";
import { getLocalPairingCode } from "./core/security/pairing.js";
import { attachLocalVoiceSocket } from "./voice/localVoice.js";
import { ACTIVE_MODEL, isGeminiConfigured } from "./providers/gemini.js";

const app = express();
const port = Number(process.env.PORT ?? 8787);
const server = createServer(app);

const ACTIVE_MODELS = (process.env.GEMINI_MODELS ?? ACTIVE_MODEL)
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);

// Data directory anchored to backend/ regardless of the working directory.
const dataDir = fileURLToPath(new URL("../data/", import.meta.url));

const memoryStore = await MemoryStore.open(dataDir);
const conversationStore = await ConversationStore.open(dataDir);

app.use(cors({ origin: process.env.ALLOWED_ORIGIN?.split(",") ?? true }));
app.use(express.json({ limit: "1mb" }));

app.get("/health", async (_request, response) => {
  response.json({
    status: "ok",
    service: "pierce-orchestrator",
    voice: { transport: "websocket", geminiAvailable: isGeminiConfigured(), models: ACTIVE_MODELS },
    memory: {
      pendingProposals: memoryStore.listProposals("pending").length,
      approvedMemories: memoryStore.listMemories().length
    }
  });
});
app.use("/api/briefings", briefingRouter);
app.use("/api/weather", weatherRouter);
app.use("/api/actions", actionsRouter);
app.use("/api/memory", createMemoryRouter({ memoryStore }));

attachLocalVoiceSocket(server, { memoryStore, conversationStore });
server.listen(port, "0.0.0.0", () => {
  console.log(`Pierce orchestrator listening on http://0.0.0.0:${port}`);
  console.log(`Teléfono en la misma red · código de emparejamiento: ${getLocalPairingCode()}`);
  console.log(`Modelos Gemini (fallback): ${ACTIVE_MODELS.join(" → ")}`);
  console.log(`Datos persistentes en: ${dataDir}`);
});
