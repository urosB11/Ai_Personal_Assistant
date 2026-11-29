import { randomUUID } from "node:crypto";
import { JsonFileStore } from "../../data/jsonFileStore.js";
import { z } from "zod";

const MAX_MESSAGES_PER_SESSION = 100;
const MAX_SESSIONS = 50;

export const ConversationMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(8000),
  at: z.string().min(1).max(40)
});
export type ConversationMessage = z.infer<typeof ConversationMessageSchema>;

export const ConversationSessionSchema = z.object({
  id: z.string().min(1).max(64),
  startedAt: z.string().min(1).max(40),
  updatedAt: z.string().min(1).max(40),
  messages: z.array(ConversationMessageSchema).default([])
});
export type ConversationSession = z.infer<typeof ConversationSessionSchema>;

export const ConversationStoreDataSchema = z.object({
  version: z.literal(1),
  sessions: z.array(ConversationSessionSchema).default([])
});
export type ConversationStoreData = z.infer<typeof ConversationStoreDataSchema>;

/**
 * Conversational memory: the history of sessions, kept separate from
 * approved permanent memories. Used by the Context Manager to restore
 * continuity across conversations.
 */
export class ConversationStore {
  private constructor(private readonly file: JsonFileStore<ConversationStoreData>) {}

  static async open(dir: string): Promise<ConversationStore> {
    const file = await JsonFileStore.open<ConversationStoreData>(dir, {
      fileName: "conversations.json",
      schema: ConversationStoreDataSchema,
      fallback: () => ({ version: 1, sessions: [] }),
      normalize: (data) => ({
        ...data,
        sessions: data.sessions
          .slice(-MAX_SESSIONS)
          .map((session) => ({ ...session, messages: session.messages.slice(-MAX_MESSAGES_PER_SESSION) }))
      })
    });
    return new ConversationStore(file);
  }

  /** Records a message, creating the session on first use. */
  async append(sessionId: string, role: "user" | "assistant", content: string): Promise<void> {
    const timestamp = new Date().toISOString();
    await this.file.update((data) => {
      let session = data.sessions.find((candidate) => candidate.id === sessionId);
      if (!session) {
        session = { id: sessionId, startedAt: timestamp, updatedAt: timestamp, messages: [] };
        data.sessions.push(session);
      }
      session.messages.push({ role, content, at: timestamp });
      if (session.messages.length > MAX_MESSAGES_PER_SESSION) {
        session.messages = session.messages.slice(-MAX_MESSAGES_PER_SESSION);
      }
      session.updatedAt = timestamp;

      // Keep only the most recently active sessions.
      data.sessions.sort((a, b) => (a.updatedAt < b.updatedAt ? -1 : 1));
      if (data.sessions.length > MAX_SESSIONS) {
        data.sessions = data.sessions.slice(-MAX_SESSIONS);
      }
    });
  }

  /**
   * Most recent messages from other sessions (chronological order), used to
   * restore continuity when a new conversation starts.
   */
  recentMessages(options: { limit: number; excludeSessionId?: string }): ConversationMessage[] {
    const sessions = this.file
      .get()
      .sessions.filter((session) => session.id !== options.excludeSessionId)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));

    const collected: ConversationMessage[] = [];
    for (const session of sessions) {
      collected.push(...session.messages.slice(-options.limit));
      if (collected.length >= options.limit) break;
    }
    return collected.slice(-options.limit);
  }

  listSessions(): ConversationSession[] {
    return [...this.file.get().sessions];
  }

  getSession(id: string): ConversationSession | undefined {
    return this.file.get().sessions.find((session) => session.id === id);
  }

  static newSessionId(): string {
    return randomUUID();
  }
}
