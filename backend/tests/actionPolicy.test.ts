import assert from "node:assert/strict";
import { evaluateAction } from "../src/core/actionPolicy.js";
import type { ActionRequest } from "../src/core/contracts.js";

function request(kind: ActionRequest["kind"], extra?: Partial<ActionRequest>): ActionRequest {
  return { kind, summary: "test", ...extra } as ActionRequest;
}

console.log("Test: read_context is allowed without approval");
{
  const decision = evaluateAction(request("read_context"));
  assert.strictEqual(decision.allowed, true);
  assert.strictEqual(decision.requiresApproval, false);
}

console.log("Test: create_task is allowed without approval");
{
  const decision = evaluateAction(request("create_task"));
  assert.strictEqual(decision.allowed, true);
  assert.strictEqual(decision.requiresApproval, false);
}

console.log("Test: delete_data is disallowed");
{
  const decision = evaluateAction(request("delete_data"));
  assert.strictEqual(decision.allowed, false);
  assert.strictEqual(decision.requiresApproval, true);
}

console.log("Test: send_message requires recipient and content");
{
  const decision = evaluateAction(request("send_message"));
  assert.strictEqual(decision.allowed, false);
  assert.strictEqual(decision.requiresApproval, true);

  const decision2 = evaluateAction(request("send_message", { recipient: "+5491112345678", content: "Hola" }));
  assert.strictEqual(decision2.allowed, true);
  assert.strictEqual(decision2.requiresApproval, true);
  assert.strictEqual(decision2.approvalSummary, "Enviar a +5491112345678: Hola");
}

console.log("Test: create_calendar_event requires recipient and content");
{
  const decision = evaluateAction(request("create_calendar_event"));
  assert.strictEqual(decision.allowed, false);
  assert.strictEqual(decision.requiresApproval, true);

  const decision2 = evaluateAction(request("create_calendar_event", { recipient: "test@example.com", content: "Reunión" }));
  assert.strictEqual(decision2.allowed, true);
  assert.strictEqual(decision2.requiresApproval, true);
}

console.log("Test: update_task is allowed without approval");
{
  const decision = evaluateAction(request("update_task"));
  assert.strictEqual(decision.allowed, true);
  assert.strictEqual(decision.requiresApproval, false);
}

console.log("Test: create_draft is allowed without approval");
{
  const decision = evaluateAction(request("create_draft"));
  assert.strictEqual(decision.allowed, true);
  assert.strictEqual(decision.requiresApproval, false);
}

console.log("\nTodos los tests de actionPolicy pasaron.");
