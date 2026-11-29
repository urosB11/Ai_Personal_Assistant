import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { gatherContext, renderSystemPrompt } from "../src/core/context/contextManager.js";
import { ConversationStore } from "../src/core/conversations/store.js";
import { createProposal, decideProposal } from "../src/core/memory/service.js";
import { MemoryStore } from "../src/core/memory/store.js";

const dir = await mkdtemp(path.join(tmpdir(), "pierce-context-"));

try {
  const memoryStore = await MemoryStore.open(dir);
  const conversationStore = await ConversationStore.open(dir);

  async function approve(category: "personal" | "project" | "operational" | "knowledge", title: string, content: string) {
    const created = await createProposal(memoryStore, { category, title, content }, { type: "manual" });
    if (created.status !== "created") throw new Error("setup failed");
    const approved = await decideProposal(memoryStore, created.proposal.id, "approved");
    if (approved.status !== "approved") throw new Error("setup failed");
    return approved.memory;
  }

  await approve("personal", "Idioma", "El usuario prefiere respuestas en español rioplatense.");
  await approve("project", "Pierce", "Pierce es el segundo cerebro del usuario.");
  await approve("project", "Proyecto viejo", "Proyecto terminado el año pasado.", );
  // mark the old project as done
  {
    const old = memoryStore.listMemories({ category: "project" }).find((m) => m.title === "Proyecto viejo");
    assert.ok(old);
    const updated = memoryStore.getMemory(old.id);
    assert.ok(updated);
    await memoryStore.saveMemory({ ...updated, state: "done" });
  }
  await approve("operational", "Entrega", "Entregar el informe el viernes.");
  await approve("knowledge", "Cálculo", "El usuario estudia cálculo multivariable.");
  await approve("knowledge", "Recetas", "El usuario colecciona recetas de cocina.");

  await createProposal(
    memoryStore,
    { category: "personal", title: "Mascota", content: "El usuario tiene un perro llamado Nube." },
    { type: "manual" }
  );

  await conversationStore.append("session-old", "user", "¿Cómo me va con Pierce?");
  await conversationStore.append("session-old", "assistant", "Bien, vas por buen camino.");
  await conversationStore.append("session-current", "user", "quiero estudiar cálculo multivariable");
  await conversationStore.append("session-current", "assistant", "Dale, armemos un plan.");

  const ctx = gatherContext(
    "quiero estudiar cálculo multivariable",
    { excludeSessionId: "session-current" },
    { memoryStore, conversationStore }
  );

  console.log("Test: personal, projects and operational context are always present");
  assert.equal(ctx.personal.length, 1);
  assert.ok(ctx.projects.some((m) => m.title === "Pierce"));
  assert.ok(!ctx.projects.some((m) => m.title === "Proyecto viejo"), "finished projects are excluded");
  assert.equal(ctx.operational.length, 1);

  console.log("Test: knowledge enters only when the query matches it");
  assert.equal(ctx.knowledge.length, 1);
  assert.equal(ctx.knowledge[0]?.title, "Cálculo", "unrelated knowledge is not sent");

  console.log("Test: recent conversation restores continuity from other sessions only");
  assert.equal(ctx.recentConversation.length, 2);
  assert.ok(ctx.recentConversation.every((m) => m.content !== "quiero estudiar cálculo multivariable"));

  console.log("Test: pending proposal count is reported");
  assert.equal(ctx.pendingProposalCount, 1);

  console.log("Test: system prompt renders persona, context and protocol");
  const prompt = renderSystemPrompt(ctx);
  assert.ok(prompt.includes("Sos Pierce"));
  assert.ok(prompt.includes("El usuario prefiere respuestas en español rioplatense."));
  assert.ok(prompt.includes("Entregar el informe el viernes."));
  assert.ok(prompt.includes("¿Cómo me va con Pierce?"));
  assert.ok(prompt.includes("1 propuesta"));
  assert.ok(prompt.includes("INTERFACES ESTRUCTURADAS"));
  assert.ok(prompt.includes("memory_proposals"));

  console.log("Test: empty store still produces a safe prompt");
  const emptyDir = await mkdtemp(path.join(tmpdir(), "pierce-context-empty-"));
  try {
    const emptyMemory = await MemoryStore.open(emptyDir);
    const emptyConversations = await ConversationStore.open(emptyDir);
    const emptyPrompt = renderSystemPrompt(
      gatherContext("hola", {}, { memoryStore: emptyMemory, conversationStore: emptyConversations })
    );
    assert.ok(emptyPrompt.includes("Todavía no hay recuerdos aprobados"));
  } finally {
    await rm(emptyDir, { recursive: true, force: true });
  }

  console.log("\nTodos los tests de contexto pasaron.");
} finally {
  await rm(dir, { recursive: true, force: true });
}
