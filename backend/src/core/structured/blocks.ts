import { z } from "zod";
import type { MemoryStore } from "../memory/store.js";
import { MemoryCategorySchema } from "../memory/schemas.js";

/**
 * Validated structured-response contract between backend and clients.
 * The model never emits HTML or executable code: it may only end its answer
 * with a JSON envelope that is parsed and validated against these schemas.
 */

const TaskItemSchema = z.object({
  title: z.string().trim().min(1).max(200),
  done: z.boolean().default(false),
  dueLabel: z.string().max(60).optional(),
  priority: z.enum(["low", "medium", "high"]).optional()
});

const TaskListBlockSchema = z.object({
  type: z.literal("task_list"),
  title: z.string().trim().min(1).max(120),
  tasks: z.array(TaskItemSchema).min(1).max(30)
});

const PlanStepSchema = z.object({
  title: z.string().trim().min(1).max(200),
  detail: z.string().max(400).optional(),
  dayLabel: z.string().max(40).optional(),
  done: z.boolean().default(false)
});

const PlanBlockSchema = z.object({
  type: z.literal("plan"),
  title: z.string().trim().min(1).max(120),
  subtitle: z.string().max(200).optional(),
  steps: z.array(PlanStepSchema).min(1).max(30)
});

const LearningModuleSchema = z.object({
  title: z.string().trim().min(1).max(160),
  topics: z.array(z.string().trim().min(1).max(160)).max(12).default([]),
  exercises: z.array(z.string().trim().min(1).max(160)).max(10).default([]),
  progress: z.number().min(0).max(1).optional()
});

const LearningRouteBlockSchema = z.object({
  type: z.literal("learning_route"),
  title: z.string().trim().min(1).max(120),
  modules: z.array(LearningModuleSchema).min(1).max(12)
});

const ProgressItemSchema = z.object({
  label: z.string().trim().min(1).max(120),
  value: z.number().min(0).max(1),
  detail: z.string().max(160).optional()
});

const ProgressBlockSchema = z.object({
  type: z.literal("progress"),
  label: z.string().trim().min(1).max(120),
  items: z.array(ProgressItemSchema).min(1).max(12)
});

const SummaryBlockSchema = z.object({
  type: z.literal("summary"),
  title: z.string().trim().min(1).max(120),
  bullets: z.array(z.string().trim().min(1).max(300)).min(1).max(15)
});

const ObjectivesBlockSchema = z.object({
  type: z.literal("objectives"),
  title: z.string().trim().min(1).max(120),
  items: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(200),
        done: z.boolean().default(false)
      })
    )
    .min(1)
    .max(20)
});

const MemoryProposalPreviewSchema = z.object({
  id: z.string().min(1).max(64),
  category: MemoryCategorySchema,
  title: z.string().min(1).max(160),
  content: z.string().min(1).max(2000)
});

const MemoryProposalsBlockSchema = z.object({
  type: z.literal("memory_proposals"),
  proposals: z.array(MemoryProposalPreviewSchema).max(10).optional()
});

export const StructuredBlockSchema = z.discriminatedUnion("type", [
  TaskListBlockSchema,
  PlanBlockSchema,
  LearningRouteBlockSchema,
  ProgressBlockSchema,
  SummaryBlockSchema,
  ObjectivesBlockSchema,
  MemoryProposalsBlockSchema
]);
export type StructuredBlock = z.infer<typeof StructuredBlockSchema>;

export const BlockEnvelopeSchema = z.object({
  blocks: z.array(StructuredBlockSchema).min(1).max(8)
});
export type BlockEnvelope = z.infer<typeof BlockEnvelopeSchema>;

const MAX_PENDING_PROPOSALS_IN_BLOCK = 10;

/**
 * Fills server-owned data into blocks the model can only reference: the
 * memory_proposals block is hydrated with the real pending proposals, so the
 * client always shows actual store state instead of model output.
 */
export function hydrateBlocks(blocks: StructuredBlock[], store: MemoryStore): StructuredBlock[] {
  return blocks.map((block) => {
    if (block.type !== "memory_proposals") return block;
    const pending = store.listProposals("pending");
    const referenced = block.proposals?.length
      ? pending.filter((proposal) => block.proposals!.some((ref) => ref.id === proposal.id))
      : [];
    const selected = (referenced.length > 0 ? referenced : pending).slice(
      0,
      MAX_PENDING_PROPOSALS_IN_BLOCK
    );
    return {
      type: "memory_proposals",
      proposals: selected.map((proposal) => ({
        id: proposal.id,
        category: proposal.category,
        title: proposal.title,
        content: proposal.content
      }))
    };
  });
}

/** Instructions appended to the system prompt so the model can emit panels. */
export const BLOCK_PROTOCOL_PROMPT = [
  "INTERFACES ESTRUCTURADAS (paneles nativos)",
  "Para mostrar información organizada, podés terminar tu respuesta con UN ÚNICO bloque de código ```json que contenga exactamente {\"blocks\":[...]} y nada más allá del bloque. Tipos y campos permitidos:",
  '- {"type":"task_list","title":str,"tasks":[{"title":str,"done":bool?,"dueLabel":str?,"priority":"low"|"medium"|"high"?}]} (máx. 30 tareas)',
  '- {"type":"plan","title":str,"subtitle":str?,"steps":[{"title":str,"detail":str?,"dayLabel":str?,"done":bool?}]} (máx. 30 pasos; usá dayLabel para días o unidades)',
  '- {"type":"learning_route","title":str,"modules":[{"title":str,"topics":[str],"exercises":[str]?,"progress":0..1?}]} (máx. 12 módulos; usá para rutas de estudio)',
  '- {"type":"progress","label":str,"items":[{"label":str,"value":0..1,"detail":str?}]} (máx. 12 indicadores)',
  '- {"type":"summary","title":str,"bullets":[str]} (máx. 15 puntos)',
  '- {"type":"objectives","title":str,"items":[{"text":str,"done":bool?}]} (máx. 20 objetivos)',
  '- {"type":"memory_proposals"} — muestra las propuestas de recuerdo pendientes de aprobación del usuario.',
  "Reglas: usá el bloque solo cuando una visualización aporte (planes, rutas de estudio, paneles de tareas, progreso, resúmenes, objetivos, propuestas de recuerdos); el texto antes del bloque debe ser corto; JSON válido, sin comentarios, sin HTML; nunca inventes datos que no estén en el contexto."
].join("\n");
