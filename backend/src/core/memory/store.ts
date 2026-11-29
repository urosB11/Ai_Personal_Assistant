import { JsonFileStore } from "../../data/jsonFileStore.js";
import type {
  Memory,
  MemoryCategory,
  MemoryStoreData,
  MemoryProposal,
  ProposalStatus
} from "./schemas.js";
import { MemoryStoreDataSchema } from "./schemas.js";

const MAX_PROPOSALS = 500;
const MAX_MEMORIES = 500;

/**
 * Persistent storage for memory proposals (pending user approval) and
 * approved permanent memories. Backed by a single JSON file with atomic
 * writes; see JsonFileStore for corruption handling.
 */
export class MemoryStore {
  private constructor(private readonly file: JsonFileStore<MemoryStoreData>) {}

  static async open(dir: string): Promise<MemoryStore> {
    const file = await JsonFileStore.open<MemoryStoreData>(dir, {
      fileName: "memory.json",
      schema: MemoryStoreDataSchema,
      fallback: () => ({ version: 1, proposals: [], memories: [] }),
      normalize: (data) => ({
        ...data,
        proposals: data.proposals.slice(-MAX_PROPOSALS),
        memories: data.memories.slice(-MAX_MEMORIES)
      })
    });
    return new MemoryStore(file);
  }

  // --- Proposals ---------------------------------------------------------

  listProposals(status?: ProposalStatus): MemoryProposal[] {
    const all = this.file.get().proposals;
    return status ? all.filter((proposal) => proposal.status === status) : [...all];
  }

  getProposal(id: string): MemoryProposal | undefined {
    return this.file.get().proposals.find((proposal) => proposal.id === id);
  }

  async saveProposal(proposal: MemoryProposal): Promise<void> {
    await this.file.update((data) => {
      const index = data.proposals.findIndex((existing) => existing.id === proposal.id);
      if (index >= 0) data.proposals[index] = proposal;
      else data.proposals.push(proposal);
    });
  }

  async deleteProposal(id: string): Promise<boolean> {
    let removed = false;
    await this.file.update((data) => {
      const before = data.proposals.length;
      data.proposals = data.proposals.filter((proposal) => proposal.id !== id);
      removed = data.proposals.length < before;
    });
    return removed;
  }

  // --- Approved memories -------------------------------------------------

  listMemories(filter?: { category?: MemoryCategory }): Memory[] {
    const all = this.file.get().memories;
    return filter ? all.filter((memory) => memory.category === filter.category) : [...all];
  }

  getMemory(id: string): Memory | undefined {
    return this.file.get().memories.find((memory) => memory.id === id);
  }

  async saveMemory(memory: Memory): Promise<void> {
    await this.file.update((data) => {
      const index = data.memories.findIndex((existing) => existing.id === memory.id);
      if (index >= 0) data.memories[index] = memory;
      else data.memories.push(memory);
    });
  }

  async deleteMemory(id: string): Promise<boolean> {
    let removed = false;
    await this.file.update((data) => {
      const before = data.memories.length;
      data.memories = data.memories.filter((memory) => memory.id !== id);
      removed = data.memories.length < before;
    });
    return removed;
  }
}
