import { randomUUID } from "node:crypto";
import type { MemoryStore } from "./store.js";
import type {
  Memory,
  MemoryCategory,
  MemoryCategory as CategoryType,
  MemoryEdit,
  MemoryProposal,
  MemoryProposalEdit,
  MemoryProposalInput,
  MemorySource
} from "./schemas.js";
import { MEMORY_CATEGORY_LABELS } from "./schemas.js";

export type ServiceResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: "not_found" | "conflict"; message: string };

export type CreateProposalOutcome =
  | { status: "created"; proposal: MemoryProposal }
  | { status: "duplicate"; existingId: string };

function nowIso(): string {
  return new Date().toISOString();
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Creates a pending proposal. Duplicates are detected against every existing
 * proposal (including rejected ones, so the user is not re-asked about
 * something already declined) and against approved memories.
 */
export async function createProposal(
  store: MemoryStore,
  input: MemoryProposalInput,
  source: MemorySource
): Promise<CreateProposalOutcome> {
  const needle = normalize(input.content);

  const existingProposal = store
    .listProposals()
    .find((proposal) => normalize(proposal.content) === needle);
  if (existingProposal) return { status: "duplicate", existingId: existingProposal.id };

  const existingMemory = store.listMemories().find((memory) => normalize(memory.content) === needle);
  if (existingMemory) return { status: "duplicate", existingId: existingMemory.id };

  const timestamp = nowIso();
  const proposal: MemoryProposal = {
    id: randomUUID(),
    category: input.category,
    title: input.title,
    content: input.content,
    status: "pending",
    source,
    createdAt: timestamp,
    updatedAt: timestamp
  };
  await store.saveProposal(proposal);
  return { status: "created", proposal };
}

/** Edits a proposal while it is still pending approval. */
export async function editProposal(
  store: MemoryStore,
  id: string,
  edit: MemoryProposalEdit
): Promise<ServiceResult<MemoryProposal>> {
  const proposal = store.getProposal(id);
  if (!proposal) return { ok: false, code: "not_found", message: "La propuesta no existe." };
  if (proposal.status !== "pending") {
    return { ok: false, code: "conflict", message: "Solo se pueden editar propuestas pendientes." };
  }

  const updated: MemoryProposal = {
    ...proposal,
    ...(edit.category !== undefined ? { category: edit.category } : {}),
    ...(edit.title !== undefined ? { title: edit.title } : {}),
    ...(edit.content !== undefined ? { content: edit.content } : {}),
    updatedAt: nowIso()
  };
  await store.saveProposal(updated);
  return { ok: true, value: updated };
}

export type DecideOutcome =
  | { status: "approved"; proposal: MemoryProposal; memory: Memory }
  | { status: "rejected"; proposal: MemoryProposal }
  | { status: "not_found" }
  | { status: "conflict"; message: string };

/**
 * Approves a proposal (optionally applying last-minute edits): the proposal
 * becomes a permanent memory that keeps its provenance. Rejecting keeps the
 * proposal recorded as rejected so the same fact is never proposed again.
 */
export async function decideProposal(
  store: MemoryStore,
  id: string,
  decision: "approved" | "rejected",
  edits?: MemoryProposalEdit
): Promise<DecideOutcome> {
  const proposal = store.getProposal(id);
  if (!proposal) return { status: "not_found" };
  if (proposal.status !== "pending") {
    return { status: "conflict", message: "Esta propuesta ya fue decidida." };
  }

  const timestamp = nowIso();
  const edited: MemoryProposal = {
    ...proposal,
    ...(edits?.category !== undefined ? { category: edits.category } : {}),
    ...(edits?.title !== undefined ? { title: edits.title } : {}),
    ...(edits?.content !== undefined ? { content: edits.content } : {}),
    updatedAt: timestamp
  };

  if (decision === "rejected") {
    const rejected: MemoryProposal = { ...edited, status: "rejected", decidedAt: timestamp };
    await store.saveProposal(rejected);
    return { status: "rejected", proposal: rejected };
  }

  const approved: MemoryProposal = { ...edited, status: "approved", decidedAt: timestamp };
  const memory: Memory = {
    id: randomUUID(),
    category: approved.category,
    title: approved.title,
    content: approved.content,
    ...(approved.category === "project" ? { state: "active" as const } : {}),
    tags: [],
    source: { ...approved.source, proposalId: approved.id },
    createdAt: timestamp,
    updatedAt: timestamp
  };
  await store.saveProposal(approved);
  await store.saveMemory(memory);
  return { status: "approved", proposal: approved, memory };
}

export async function removeProposal(store: MemoryStore, id: string): Promise<boolean> {
  return store.deleteProposal(id);
}

/** Updates an approved memory (title, content, project state, tags, links). */
export async function updateMemory(
  store: MemoryStore,
  id: string,
  edit: MemoryEdit
): Promise<ServiceResult<Memory>> {
  const memory = store.getMemory(id);
  if (!memory) return { ok: false, code: "not_found", message: "El recuerdo no existe." };

  const updated: Memory = {
    ...memory,
    ...(edit.title !== undefined ? { title: edit.title } : {}),
    ...(edit.content !== undefined ? { content: edit.content } : {}),
    ...(edit.state !== undefined ? { state: edit.state } : {}),
    ...(edit.tags !== undefined ? { tags: edit.tags } : {}),
    ...(edit.linkedConversationId !== undefined
      ? { linkedConversationId: edit.linkedConversationId }
      : {}),
    updatedAt: nowIso()
  };
  await store.saveMemory(updated);
  return { ok: true, value: updated };
}

export async function removeMemory(store: MemoryStore, id: string): Promise<boolean> {
  return store.deleteMemory(id);
}

// --- Queries -------------------------------------------------------------

const SCORE_ORDER = (a: Memory, b: Memory) => (a.updatedAt < b.updatedAt ? 1 : -1);

/** Approved memories matching a free-text query, newest first. */
export function searchMemories(
  store: MemoryStore,
  filter: { category?: MemoryCategory; q?: string } = {}
): Memory[] {
  let memories = store.listMemories(filter.category ? { category: filter.category } : undefined);
  const query = normalize(filter.q ?? "");
  if (query) {
    const tokens = query.split(" ").filter(Boolean);
    memories = memories.filter((memory) => {
      const haystack = normalize(`${memory.title} ${memory.content} ${memory.tags.join(" ")}`);
      return tokens.every((token) => haystack.includes(token));
    });
  }
  return memories.sort(SCORE_ORDER);
}

export type DailySummary = {
  date: string;
  generatedAt: string;
  timeZone: string;
  totalPending: number;
  totalApproved: number;
  byCategory: Array<{
    category: CategoryType;
    label: string;
    count: number;
    proposals: Array<Pick<MemoryProposal, "id" | "title" | "content" | "createdAt">>;
  }>;
};

/**
 * Daily digest of pending memory proposals, grouped by category.
 * Computed on request — there is no background job pretending to run.
 */
export function buildDailySummary(store: MemoryStore, now: Date = new Date()): DailySummary {
  const timeZone = process.env.TIME_ZONE ?? "America/Argentina/Cordoba";
  let date: string;
  try {
    // formatToParts keeps this correct across ICU versions (en-CA is not
    // guaranteed to render ISO dates).
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(now);
    const value = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((part) => part.type === type)?.value ?? "";
    const [year, month, day] = [value("year"), value("month"), value("day")];
    date = year && month && day ? `${year}-${month}-${day}` : now.toISOString().slice(0, 10);
  } catch {
    date = now.toISOString().slice(0, 10);
  }

  const pending = store.listProposals("pending");
  const byCategory = (Object.keys(MEMORY_CATEGORY_LABELS) as MemoryCategory[]).map((category) => {
    const proposals = pending
      .filter((proposal) => proposal.category === category)
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
      .slice(0, 20)
      .map(({ id, title, content, createdAt }) => ({ id, title, content, createdAt }));
    return {
      category,
      label: MEMORY_CATEGORY_LABELS[category],
      count: proposals.length,
      proposals
    };
  });

  return {
    date,
    generatedAt: now.toISOString(),
    timeZone,
    totalPending: pending.length,
    totalApproved: store.listMemories().length,
    byCategory
  };
}
