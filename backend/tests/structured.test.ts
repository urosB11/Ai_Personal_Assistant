import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createProposal, decideProposal } from "../src/core/memory/service.js";
import { MemoryStore } from "../src/core/memory/store.js";
import { hydrateBlocks } from "../src/core/structured/blocks.js";
import { parseStructuredResponse } from "../src/core/structured/parse.js";

console.log("Test: valid envelope yields text + validated blocks (defaults applied)");
{
  const raw = [
    "Organizá tu semana así:",
    "",
    "```json",
    '{"blocks":[{"type":"task_list","title":"Semana","tasks":[{"title":"Estudiar cálculo"},{"title":"Entregar informe","dueLabel":"viernes","priority":"high"}]}]}',
    "```"
  ].join("\n");
  const parsed = parseStructuredResponse(raw);
  assert.equal(parsed.text, "Organizá tu semana así:");
  assert.equal(parsed.blocks.length, 1);
  const block = parsed.blocks[0];
  assert.ok(block && block.type === "task_list");
  assert.equal(block.tasks.length, 2);
  assert.equal(block.tasks[0].done, false, "done defaults to false");
  assert.equal(block.tasks[1].priority, "high");
}

console.log("Test: plain text without fence is untouched");
{
  const parsed = parseStructuredResponse("Hola, ¿cómo andás?");
  assert.equal(parsed.text, "Hola, ¿cómo andás?");
  assert.equal(parsed.blocks.length, 0);
}

console.log("Test: invalid block types are dropped, prose is kept");
{
  const raw = 'Mirá el panel:\n\n```json\n{"blocks":[{"type":"iframe","html":"<script>x</script>"}]}\n```';
  const parsed = parseStructuredResponse(raw);
  assert.equal(parsed.blocks.length, 0, "HTML/unknown blocks never reach the client");
  assert.equal(parsed.text, "Mirá el panel:");
}

console.log("Test: malformed JSON inside a closed fence keeps the answer");
{
  const raw = "Ejemplo:\n```json\n{esto no es json}\n```";
  const parsed = parseStructuredResponse(raw);
  assert.equal(parsed.text, raw, "nothing is lost");
  assert.equal(parsed.blocks.length, 0);
}

console.log("Test: truncated fence (streaming cut) is dropped, not shown raw");
{
  const raw = 'Listo:\n\n```json\n{"blocks":[{"type":"summary","title":"S","bullets":["a"]';
  const parsed = parseStructuredResponse(raw);
  assert.equal(parsed.text, "Listo:");
  assert.equal(parsed.blocks.length, 0);
}

console.log("Test: envelope without blocks is treated as prose fallback");
{
  const raw = 'Texto\n\n```json\n{"foo":1}\n```';
  const parsed = parseStructuredResponse(raw);
  assert.equal(parsed.text, "Texto");
  assert.equal(parsed.blocks.length, 0);
}

console.log("Test: memory_proposals block is hydrated from the store");
{
  const dir = await mkdtemp(path.join(tmpdir(), "pierce-structured-"));
  try {
    const store = await MemoryStore.open(dir);
    const first = await createProposal(
      store,
      { category: "personal", title: "Mate", content: "El usuario toma mate por la mañana." },
      { type: "manual" }
    );
    await createProposal(
      store,
      { category: "operational", title: "Gimnasio", content: "El usuario entrena los lunes y miércoles." },
      { type: "manual" }
    );
    assert.equal(first.status, "created");

    const emptyBlock = hydrateBlocks([{ type: "memory_proposals" }], store);
    assert.equal(emptyBlock[0]?.type, "memory_proposals");
    if (emptyBlock[0]?.type !== "memory_proposals") throw new Error("unreachable");
    assert.equal(emptyBlock[0].proposals?.length, 2, "all pending proposals are included");

    const withIds = hydrateBlocks(
      [{ type: "memory_proposals", proposals: [{ id: "missing-id", category: "personal", title: "x", content: "y" }] }],
      store
    );
    if (withIds[0]?.type !== "memory_proposals") throw new Error("unreachable");
    assert.equal(withIds[0].proposals?.length, 2, "unknown ids fall back to the real pending list");

    // After approval the proposal leaves the pending list.
    if (first.status !== "created") throw new Error("unreachable");
    const approved = await decideProposal(store, first.proposal.id, "approved");
    assert.equal(approved.status, "approved");
    const after = hydrateBlocks([{ type: "memory_proposals" }], store);
    if (after[0]?.type !== "memory_proposals") throw new Error("unreachable");
    assert.equal(after[0].proposals?.length, 1, "approved proposals are no longer pending");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

console.log("\nTodos los tests de interfaces estructuradas pasaron.");
