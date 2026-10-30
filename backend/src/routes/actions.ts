import { Router } from "express";
import { z } from "zod";
import { evaluateAction } from "../core/actionPolicy.js";

const actionSchema = z.object({
  kind: z.enum(["read_context", "create_task", "update_task", "create_draft", "send_message", "create_calendar_event", "delete_data"]),
  summary: z.string().trim().min(1).max(500),
  recipient: z.string().trim().min(1).max(120).optional(),
  content: z.string().trim().min(1).max(4000).optional()
});

export const actionsRouter = Router();

actionsRouter.post("/evaluate", (request, response) => {
  const parsed = actionSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid action", details: parsed.error.flatten() });
  return response.json(evaluateAction(parsed.data));
});

