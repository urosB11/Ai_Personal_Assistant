import { BLOCK_PROTOCOL_PROMPT } from "../structured/blocks.js";
import type { ConversationMessage } from "../conversations/store.js";
import type { ConversationStore } from "../conversations/store.js";
import type { Memory, MemoryCategory } from "../memory/schemas.js";
import type { MemoryStore } from "../memory/store.js";

export type ContextDeps = {
  memoryStore: MemoryStore;
  conversationStore: ConversationStore;
};

export type GatheredContext = {
  personal: Memory[];
  projects: Memory[];
  operational: Memory[];
  knowledge: Memory[];
  recentConversation: ConversationMessage[];
  pendingProposalCount: number;
  nowLabel: string;
};

const LIMITS = {
  personal: 10,
  projects: 6,
  operational: 8,
  knowledge: 4,
  recentMessages: 6
};

const MAX_CONTENT_CHARS = 300;
const MAX_MESSAGE_CHARS = 140;

/** Minimal Spanish stopword list; tokens are de-accented before matching. */
const STOPWORDS = new Set([
  "para", "como", "quiero", "puedo", "esta", "este", "estas", "estos", "mas", "pero",
  "porque", "tengo", "hacer", "sobre", "cuando", "donde", "cual", "cuales", "los",
  "las", "una", "uno", "del", "con", "sin", "sus", "mis", "tus", "muy", "hay", "son",
  "estoy", "estamos", "pierce", "ayuda", "decime", "ver", "sobre", "entre", "hasta",
  "desde", "tengo", "queria", "podes", "puede", "ser", "estar", "tiene", "tienen"
]);

function deaccent(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function tokenize(text: string): string[] {
  return deaccent(text.toLowerCase())
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 4 && !STOPWORDS.has(token));
}

function scoreMemory(memory: Memory, tokens: string[]): number {
  if (tokens.length === 0) return 0;
  const title = deaccent(memory.title.toLowerCase());
  const content = deaccent(memory.content.toLowerCase());
  const tags = deaccent(memory.tags.join(" ").toLowerCase());

  let score = 0;
  for (const token of tokens) {
    if (title.includes(token)) score += 3;
    if (tags.includes(token)) score += 2;
    if (content.includes(token)) score += 1;
  }
  return score;
}

function byUpdatedAtDesc(a: Memory, b: Memory): number {
  return a.updatedAt < b.updatedAt ? 1 : -1;
}

function formatNow(now: Date): string {
  const timeZone = process.env.TIME_ZONE ?? "America/Argentina/Cordoba";
  try {
    return new Intl.DateTimeFormat("es-AR", {
      timeZone,
      weekday: "long",
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit"
    }).format(now);
  } catch {
    return now.toLocaleString("es-AR");
  }
}

/**
 * Selects the subset of stored knowledge that is relevant for one turn.
 * Personal memory, active projects and pending operational items are always
 * included (bounded); knowledge and cross-conversation references only enter
 * when the query actually matches them. Nothing is ever sent wholesale.
 */
export function gatherContext(
  query: string,
  options: { excludeSessionId?: string; now?: Date },
  deps: ContextDeps
): GatheredContext {
  const approved = deps.memoryStore.listMemories();
  const inCategory = (category: MemoryCategory) =>
    approved.filter((memory) => memory.category === category);

  const personal = inCategory("personal").sort(byUpdatedAtDesc).slice(0, LIMITS.personal);
  const projects = inCategory("project")
    .filter((memory) => memory.state !== "done")
    .sort(byUpdatedAtDesc)
    .slice(0, LIMITS.projects);
  const operational = inCategory("operational").sort(byUpdatedAtDesc).slice(0, LIMITS.operational);

  const tokens = tokenize(query);
  const knowledge = inCategory("knowledge")
    .concat(inCategory("conversational"))
    .map((memory) => ({ memory, score: scoreMemory(memory, tokens) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, LIMITS.knowledge)
    .map((entry) => entry.memory);

  return {
    personal,
    projects,
    operational,
    knowledge,
    recentConversation: deps.conversationStore.recentMessages({
      limit: LIMITS.recentMessages,
      excludeSessionId: options.excludeSessionId
    }),
    pendingProposalCount: deps.memoryStore.listProposals("pending").length,
    nowLabel: formatNow(options.now ?? new Date())
  };
}

function memoryLine(memory: Memory): string {
  const content =
    memory.content.length > MAX_CONTENT_CHARS
      ? `${memory.content.slice(0, MAX_CONTENT_CHARS)}…`
      : memory.content;
  const state = memory.state ? ` [estado: ${memory.state}]` : "";
  return `- ${memory.title}${state}: ${content}`;
}

function section(title: string, lines: string[], emptyLabel: string): string[] {
  return ["", title, ...(lines.length > 0 ? lines : [emptyLabel])];
}

/**
 * Renders the per-turn system prompt: persona, safety rules, selected
 * context and the structured-interface protocol. Provider-agnostic — any
 * LLMProvider can consume it.
 */
export function renderSystemPrompt(ctx: GatheredContext): string {
  const parts: string[] = [];

  parts.push(
    "IDENTIDAD Y ESTILO",
    "Sos Pierce, un asistente personal inteligente en español rioplatense (voseo). Sos cercano, proactivo y pedagógico: actuás como asistente personal, organizador, colaborador de proyectos y tutor de estudio. Ayudás a pensar y aprender: explicás paso a paso, preguntás para comprobar comprensión y proponés acciones concretas, sin entregar respuestas indiscriminadas. Respondé con claridad y brevedad.",
    "",
    "REGLAS",
    "- No inventes datos, tareas, eventos ni logros. Usá solo el contexto provisto; si falta información, pedila.",
    "- No afirmes haber ejecutado acciones: todavía no tenés herramientas conectadas para agenda, tareas ni Notion. Si te piden una acción externa, explicá que esa herramienta aún no está conectada.",
    "- El usuario controla su memoria permanente: nunca digas que guardaste algo. Los datos detectados quedan como propuestas que él aprueba, rechaza o edita.",
    "- Cuando organices algo (semana, plan, ruta de estudio), apoyate en las tareas y compromisos del contexto; si no hay, aclará que necesitás esa información."
  );

  parts.push(...section(
    "CONTEXTO — MEMORIA APROBADA DEL USUARIO",
    [
      ...(ctx.personal.length > 0
        ? ["Personal:", ...ctx.personal.map(memoryLine)]
        : []),
      ...(ctx.projects.length > 0
        ? ["Proyectos activos:", ...ctx.projects.map(memoryLine)]
        : []),
      ...(ctx.operational.length > 0
        ? ["Tareas y compromisos:", ...ctx.operational.map(memoryLine)]
        : []),
      ...(ctx.knowledge.length > 0
        ? ["Conocimiento relevante:", ...ctx.knowledge.map(memoryLine)]
        : [])
    ],
    "(Todavía no hay recuerdos aprobados. No asumas datos del usuario.)"
  ));

  if (ctx.recentConversation.length > 0) {
    parts.push("", "CONVERSACIONES RECIENTES (para continuidad):");
    for (const message of ctx.recentConversation) {
      const speaker = message.role === "user" ? "Usuario" : "Pierce";
      const content =
        message.content.length > MAX_MESSAGE_CHARS
          ? `${message.content.slice(0, MAX_MESSAGE_CHARS)}…`
          : message.content;
      parts.push(`- ${speaker}: ${content}`);
    }
  }

  parts.push(
    "",
    `FECHA Y HORA ACTUALES: ${ctx.nowLabel}.`,
    ctx.pendingProposalCount > 0
      ? `Hay ${ctx.pendingProposalCount} propuesta(s) de recuerdo esperando aprobación del usuario. Mencionalas solo si el usuario pregunta por sus recuerdos o conviene revisarlas; nunca las des por guardadas.`
      : "No hay propuestas de recuerdo pendientes.",
    "",
    BLOCK_PROTOCOL_PROMPT
  );

  return parts.join("\n");
}
