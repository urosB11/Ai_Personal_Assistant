import { z } from "zod";

/** The five memory categories of the second brain. */
export const MEMORY_CATEGORIES = ["personal", "project", "conversational", "operational", "knowledge"] as const;
export const MemoryCategorySchema = z.enum(MEMORY_CATEGORIES);
export type MemoryCategory = z.infer<typeof MemoryCategorySchema>;

export const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  personal: "Personal",
  project: "Proyectos",
  conversational: "Conversaciones",
  operational: "Operativo (tareas y compromisos)",
  knowledge: "Conocimiento"
};

/** Where a memory or proposal came from, so provenance is never lost. */
export const MemorySourceSchema = z.object({
  type: z.enum(["conversation", "manual", "extraction"]),
  sessionId: z.string().max(64).optional(),
  excerpt: z.string().max(500).optional(),
  proposalId: z.string().max(64).optional()
});
export type MemorySource = z.infer<typeof MemorySourceSchema>;

export const ProposalStatusSchema = z.enum(["pending", "approved", "rejected"]);
export type ProposalStatus = z.infer<typeof ProposalStatusSchema>;

/** Lifecycle state for project memories. */
export const ProjectStateSchema = z.enum(["active", "paused", "done"]);
export type ProjectState = z.infer<typeof ProjectStateSchema>;

export const MemoryProposalSchema = z.object({
  id: z.string().min(1).max(64),
  category: MemoryCategorySchema,
  title: z.string().min(1).max(160),
  content: z.string().min(1).max(2000),
  status: ProposalStatusSchema,
  source: MemorySourceSchema,
  createdAt: z.string().min(1).max(40),
  updatedAt: z.string().min(1).max(40),
  decidedAt: z.string().max(40).optional()
});
export type MemoryProposal = z.infer<typeof MemoryProposalSchema>;

export const MemorySchema = z.object({
  id: z.string().min(1).max(64),
  category: MemoryCategorySchema,
  title: z.string().min(1).max(160),
  content: z.string().min(1).max(2000),
  state: ProjectStateSchema.optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  source: MemorySourceSchema,
  linkedConversationId: z.string().max(64).optional(),
  createdAt: z.string().min(1).max(40),
  updatedAt: z.string().min(1).max(40)
});
export type Memory = z.infer<typeof MemorySchema>;

/** Input for creating a proposal (manual or extracted). */
export const MemoryProposalInputSchema = z.object({
  category: MemoryCategorySchema,
  title: z.string().trim().min(1).max(160),
  content: z.string().trim().min(1).max(2000)
});
export type MemoryProposalInput = z.infer<typeof MemoryProposalInputSchema>;

/** Edits allowed on a proposal before approval. */
export const MemoryProposalEditSchema = MemoryProposalInputSchema.partial();
export type MemoryProposalEdit = z.infer<typeof MemoryProposalEditSchema>;

/** Edits allowed on an approved memory. */
export const MemoryEditSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    content: z.string().trim().min(1).max(2000),
    state: ProjectStateSchema,
    tags: z.array(z.string().trim().min(1).max(40)).max(10),
    linkedConversationId: z.string().max(64)
  })
  .partial();
export type MemoryEdit = z.infer<typeof MemoryEditSchema>;

/** Persisted document schema for data/memory.json. */
export const MemoryStoreDataSchema = z.object({
  version: z.literal(1),
  proposals: z.array(MemoryProposalSchema).default([]),
  memories: z.array(MemorySchema).default([])
});
export type MemoryStoreData = z.infer<typeof MemoryStoreDataSchema>;
