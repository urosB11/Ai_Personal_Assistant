import { Router } from "express";
import type { Response } from "express";
import { z } from "zod";
import { createGeminiProvider } from "../../providers/gemini.js";
import { matchesPairingCode } from "../security/pairing.js";
import { extractProposalInputs } from "./extract.js";
import {
  MemoryCategorySchema,
  MemoryEditSchema,
  MemoryProposalEditSchema,
  MemoryProposalInputSchema,
  ProposalStatusSchema,
  type MemoryProposal
} from "./schemas.js";
import type { MemoryStore } from "./store.js";
import {
  buildDailySummary,
  createProposal,
  decideProposal,
  editProposal,
  removeMemory,
  removeProposal,
  searchMemories,
  updateMemory
} from "./service.js";

export type MemoryRouterDeps = {
  memoryStore: MemoryStore;
};

const idParamSchema = z.string().min(1).max(64);

function sendServiceError(
  response: Response,
  result: { ok: false; code: "not_found" | "conflict"; message: string }
): void {
  response.status(result.code === "not_found" ? 404 : 409).json({
    error: result.code,
    message: result.message
  });
}

/**
 * Memory API. Every route requires the pairing code in the `x-pierce-code`
 * header: memories are personal data and must not be readable by any device
 * on the LAN.
 */
export function createMemoryRouter(deps: MemoryRouterDeps): Router {
  const router = Router();

  router.use((request, response, next) => {
    const provided = request.header("x-pierce-code") ?? "";
    if (!matchesPairingCode(provided)) {
      response.status(401).json({ error: "unauthorized", message: "Código de emparejamiento inválido." });
      return;
    }
    next();
  });

  // --- Proposals ---------------------------------------------------------

  router.get("/proposals", (request, response) => {
    const status = ProposalStatusSchema.safeParse(request.query.status ?? "pending");
    const proposals = deps.memoryStore.listProposals(status.success ? status.data : "pending");
    response.json({ proposals });
  });

  router.post("/proposals", async (request, response) => {
    const parsed = MemoryProposalInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return response
        .status(400)
        .json({ error: "invalid_proposal", details: parsed.error.flatten() });
    }
    const outcome = await createProposal(deps.memoryStore, parsed.data, { type: "manual" });
    if (outcome.status === "duplicate") {
      return response.status(409).json({ error: "duplicate", existingId: outcome.existingId });
    }
    return response.status(201).json({ proposal: outcome.proposal });
  });

  router.post("/proposals/extract", async (request, response) => {
    const parsed = z
      .object({
        sessionId: z.string().max(64).optional(),
        messages: z
          .array(
            z.object({
              role: z.enum(["user", "assistant"]),
              content: z.string().min(1).max(4000)
            })
          )
          .min(1)
          .max(40)
      })
      .safeParse(request.body);
    if (!parsed.success) {
      return response
        .status(400)
        .json({ error: "invalid_extract_input", details: parsed.error.flatten() });
    }

    try {
      const inputs = await extractProposalInputs(
        parsed.data.messages,
        createGeminiProvider(),
        AbortSignal.timeout(30_000)
      );
      const created: MemoryProposal[] = [];
      let duplicates = 0;
      for (const input of inputs) {
        const outcome = await createProposal(deps.memoryStore, input, {
          type: "extraction",
          ...(parsed.data.sessionId ? { sessionId: parsed.data.sessionId } : {})
        });
        if (outcome.status === "created") created.push(outcome.proposal);
        else duplicates += 1;
      }
      return response.json({ created, duplicates });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Error desconocido";
      return response.status(502).json({ error: "extraction_failed", message });
    }
  });

  router.patch("/proposals/:id", async (request, response) => {
    const id = idParamSchema.safeParse(request.params.id);
    if (!id.success) return response.status(400).json({ error: "invalid_id" });
    const parsed = MemoryProposalEditSchema.safeParse(request.body);
    if (!parsed.success) {
      return response.status(400).json({ error: "invalid_edit", details: parsed.error.flatten() });
    }
    const result = await editProposal(deps.memoryStore, id.data, parsed.data);
    if (!result.ok) return sendServiceError(response, result);
    return response.json({ proposal: result.value });
  });

  router.post("/proposals/:id/approve", async (request, response) => {
    const id = idParamSchema.safeParse(request.params.id);
    if (!id.success) return response.status(400).json({ error: "invalid_id" });
    const edits = request.body ? MemoryProposalEditSchema.safeParse(request.body) : { success: true as const, data: {} };
    if (!edits.success) {
      return response.status(400).json({ error: "invalid_edit", details: edits.error.flatten() });
    }
    const result = await decideProposal(deps.memoryStore, id.data, "approved", edits.data);
    if (result.status === "not_found") return response.status(404).json({ error: "not_found" });
    if (result.status !== "approved") {
      return response.status(409).json({ error: "conflict", message: "Esta propuesta ya fue decidida." });
    }
    return response.json({ proposal: result.proposal, memory: result.memory });
  });

  router.post("/proposals/:id/reject", async (request, response) => {
    const id = idParamSchema.safeParse(request.params.id);
    if (!id.success) return response.status(400).json({ error: "invalid_id" });
    const result = await decideProposal(deps.memoryStore, id.data, "rejected");
    if (result.status === "not_found") return response.status(404).json({ error: "not_found" });
    if (result.status === "conflict") return response.status(409).json({ error: "conflict", message: result.message });
    return response.json({ proposal: result.proposal });
  });

  router.delete("/proposals/:id", async (request, response) => {
    const id = idParamSchema.safeParse(request.params.id);
    if (!id.success) return response.status(400).json({ error: "invalid_id" });
    const removed = await removeProposal(deps.memoryStore, id.data);
    if (!removed) return response.status(404).json({ error: "not_found" });
    return response.status(204).end();
  });

  // --- Approved memories -------------------------------------------------

  router.get("/memories", (request, response) => {
    const category = MemoryCategorySchema.safeParse(request.query.category);
    const query = typeof request.query.q === "string" ? request.query.q : undefined;
    const memories = searchMemories(deps.memoryStore, {
      ...(category.success ? { category: category.data } : {}),
      ...(query ? { q: query } : {})
    });
    response.json({ memories });
  });

  router.patch("/memories/:id", async (request, response) => {
    const id = idParamSchema.safeParse(request.params.id);
    if (!id.success) return response.status(400).json({ error: "invalid_id" });
    const parsed = MemoryEditSchema.safeParse(request.body);
    if (!parsed.success) {
      return response.status(400).json({ error: "invalid_edit", details: parsed.error.flatten() });
    }
    const result = await updateMemory(deps.memoryStore, id.data, parsed.data);
    if (!result.ok) return sendServiceError(response, result);
    return response.json({ memory: result.value });
  });

  router.delete("/memories/:id", async (request, response) => {
    const id = idParamSchema.safeParse(request.params.id);
    if (!id.success) return response.status(400).json({ error: "invalid_id" });
    const removed = await removeMemory(deps.memoryStore, id.data);
    if (!removed) return response.status(404).json({ error: "not_found" });
    return response.status(204).end();
  });

  // --- Daily digest ------------------------------------------------------

  router.get("/summary/daily", (_request, response) => {
    response.json(buildDailySummary(deps.memoryStore));
  });

  return router;
}
