import { Router } from "express";
import { z } from "zod";
import { buildMorningBriefing } from "../core/briefing.js";

const briefingSchema = z.object({
  assistantName: z.string().trim().min(1).max(40),
  userName: z.string().trim().min(1).max(80),
  dateLabel: z.string().trim().min(1),
  weatherSummary: z.string().trim().min(1).optional(),
  pendingTasks: z.array(z.object({ title: z.string().trim().min(1), dueLabel: z.string().optional() })).default([]),
  agenda: z.array(z.object({ title: z.string().trim().min(1), timeLabel: z.string().trim().min(1) })).default([]),
  projects: z.array(z.object({ project: z.string().trim().min(1), phase: z.string().trim().min(1), nextTask: z.string().optional() })).default([])
});

export const briefingRouter = Router();

briefingRouter.post("/preview", (request, response) => {
  const parsed = briefingSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: "Invalid briefing input", details: parsed.error.flatten() });
  return response.json(buildMorningBriefing(parsed.data));
});

