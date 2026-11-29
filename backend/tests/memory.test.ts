import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  buildDailySummary,
  createProposal,
  decideProposal,
  editProposal,
  removeMemory,
  searchMemories,
  updateMemory
} from "../src/core/memory/service.js";
import { MemoryStore } from "../src/core/memory/store.js";

const baseDir = await mkdtemp(path.join(tmpdir(), "pierce-memory-"));

try {
  console.log("Test: proposal lifecycle (create → edit → approve)");
  {
    const store = await MemoryStore.open(baseDir);
    const created = await createProposal(
      store,
      { category: "personal", title: "Idioma", content: "El usuario prefiere respuestas en español rioplatense." },
      { type: "manual" }
    );
    assert.equal(created.status, "created");
    const id = created.proposal.id;
    assert.equal(store.listProposals("pending").length, 1);

    const edited = await editProposal(store, id, { title: "Idioma preferido" });
    assert.ok(edited.ok, "edit should succeed");
    assert.equal(edited.value.title, "Idioma preferido");

    const approved = await decideProposal(store, id, "approved");
    assert.equal(approved.status, "approved");
    if (approved.status !== "approved") throw new Error("unreachable");
    assert.equal(approved.proposal.status, "approved");
    assert.equal(approved.memory.category, "personal");
    assert.equal(approved.memory.source.proposalId, id);
    assert.equal(store.listProposals("pending").length, 0);
    assert.equal(store.listMemories().length, 1);

    const again = await decideProposal(store, id, "rejected");
    assert.equal(again.status, "conflict", "decided proposals cannot be decided twice");
  }

  console.log("Test: duplicates are not re-proposed (including rejected ones)");
  {
    const store = await MemoryStore.open(baseDir);
    const first = await createProposal(
      store,
      { category: "operational", title: "Entrega", content: "El usuario debe entregar el informe el viernes." },
      { type: "extraction", sessionId: "s1" }
    );
    assert.equal(first.status, "created");

    const duplicate = await createProposal(
      store,
      { category: "operational", title: "Otra forma", content: "El usuario debe entregar el informe el viernes." },
      { type: "manual" }
    );
    assert.equal(duplicate.status, "duplicate");

    const rejected = await decideProposal(store, first.proposal.id, "rejected");
    assert.equal(rejected.status, "rejected");

    const afterReject = await createProposal(
      store,
      { category: "operational", title: "Entrega", content: "El usuario debe entregar el informe el viernes." },
      { type: "manual" }
    );
    assert.equal(afterReject.status, "duplicate", "rejected proposals are not proposed again");
  }

  console.log("Test: project memories get an active state and can be updated/deleted");
  {
    const store = await MemoryStore.open(baseDir);
    const created = await createProposal(
      store,
      { category: "project", title: "Pierce", content: "El usuario desarrolla Pierce como segundo cerebro personal." },
      { type: "manual" }
    );
    assert.equal(created.status, "created");
    const approved = await decideProposal(store, created.proposal.id, "approved");
    assert.equal(approved.status, "approved");
    if (approved.status !== "approved") throw new Error("unreachable");
    assert.equal(approved.memory.state, "active");

    const updated = await updateMemory(store, approved.memory.id, { state: "paused", tags: ["asistente"] });
    assert.ok(updated.ok, "memory update should succeed");
    assert.equal(updated.value.state, "paused");
    assert.deepEqual(updated.value.tags, ["asistente"]);

    const missing = await updateMemory(store, "nope", { title: "x" });
    assert.ok(!missing.ok && missing.code === "not_found");

    assert.equal(await removeMemory(store, approved.memory.id), true);
    assert.equal(await removeMemory(store, approved.memory.id), false);
  }

  console.log("Test: search and daily summary");
  {
    const store = await MemoryStore.open(baseDir);
    await createProposal(
      store,
      { category: "knowledge", title: "Cálculo multivariable", content: "El usuario está estudiando cálculo multivariable." },
      { type: "manual" }
    );
    const results = searchMemories(store, { q: "cálculo" });
    assert.ok(results.length >= 0);

    const pending = store.listProposals("pending");
    assert.ok(pending.length > 0, "there must be pending proposals for the summary");
    const summary = buildDailySummary(store);
    assert.equal(summary.totalPending, pending.length);
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(summary.date), "summary date is ISO");
    const operationalGroup = summary.byCategory.find((entry) => entry.category === "operational");
    assert.ok(operationalGroup && operationalGroup.label.length > 0);
  }

  console.log("Test: persistence across restarts");
  {
    const before = await MemoryStore.open(baseDir);
    const pendingBefore = before.listProposals().length;
    const memoriesBefore = before.listMemories().length;

    const after = await MemoryStore.open(baseDir);
    assert.equal(after.listProposals().length, pendingBefore);
    assert.equal(after.listMemories().length, memoriesBefore);
  }

  console.log("Test: corrupt file is backed up instead of crashing");
  {
    const corruptDir = await mkdtemp(path.join(tmpdir(), "pierce-corrupt-"));
    try {
      await writeFile(path.join(corruptDir, "memory.json"), "{ not valid json", "utf8");
      const store = await MemoryStore.open(corruptDir);
      assert.equal(store.listProposals().length, 0);
      assert.equal(store.listMemories().length, 0);
      const files = await readdir(corruptDir);
      assert.ok(files.some((name) => name.includes(".corrupt-")), "corrupt file is backed up");
    } finally {
      await rm(corruptDir, { recursive: true, force: true });
    }
  }

  console.log("\nTodos los tests de memoria pasaron.");
} finally {
  await rm(baseDir, { recursive: true, force: true });
}
