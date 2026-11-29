import { z } from "zod";
import type { ProviderMessage } from "../../providers/provider.js";
import type { MemoryProposalInput } from "./schemas.js";
import { MemoryCategorySchema } from "./schemas.js";

const EXTRACTION_SYSTEM: ProviderMessage = {
  role: "system",
  content: [
    "Sos el sistema de memoria de Pierce, un asistente personal. Detectá datos DURADEROS y útiles del usuario en la conversación.",
    "Respondé SOLO con un array JSON (sin texto adicional) de hasta 3 elementos con la forma:",
    '[{"category":"personal|project|operational|knowledge|conversational","title":"...","content":"..."}]',
    "Categorías: personal (preferencias, objetivos personales, hábitos, contexto vital, intereses); project (proyectos: nombre, objetivos, decisiones, estado, próximos pasos); operational (tareas, compromisos, fechas límite, agenda); knowledge (estudios, libros, conceptos, material de estudio); conversational (referencias a conversaciones anteriores que el usuario retoma).",
    "Reglas: no inventes datos; no incluyas saludos ni datos transitorios; title máximo 80 caracteres y descriptivo; content en tercera persona y breve (ej.: 'El usuario quiere estudiar cálculo multivariable a partir de marzo'). Si no hay nada duradero, respondé []."
  ].join("\n")
};

const ExtractionItemSchema = z.object({
  category: MemoryCategorySchema,
  title: z.string().trim().min(1).max(120),
  content: z.string().trim().min(1).max(1000)
});

const MAX_ITEMS = 3;
const MAX_TRANSCRIPT_MESSAGES = 12;
const MAX_MESSAGE_CHARS = 300;

function buildTranscript(messages: Array<{ role: "user" | "assistant"; content: string }>): string {
  return messages
    .slice(-MAX_TRANSCRIPT_MESSAGES)
    .map((message) => {
      const speaker = message.role === "user" ? "Usuario" : "Pierce";
      const content = message.content.slice(0, MAX_MESSAGE_CHARS);
      return `${speaker}: ${content}`;
    })
    .join("\n");
}

function parseJsonLoose(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // continue with heuristics
  }
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) {
    try {
      return JSON.parse(fence[1]);
    } catch {
      // continue with heuristics
    }
  }
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      // give up
    }
  }
  return null;
}

/**
 * Asks the active provider to extract durable facts from a transcript.
 * Every item is validated with Zod; malformed output yields an empty result
 * instead of throwing, so memory extraction can never break the chat flow.
 */
export async function extractProposalInputs(
  messages: Array<{ role: "user" | "assistant"; content: string }>,
  provider: {
    generateStream(
      messages: ProviderMessage[],
      onDelta: (delta: string) => void,
      signal: AbortSignal
    ): Promise<string>;
  },
  signal: AbortSignal
): Promise<MemoryProposalInput[]> {
  if (messages.length === 0) return [];

  const response = await provider.generateStream(
    [EXTRACTION_SYSTEM, { role: "user", content: buildTranscript(messages) }],
    () => undefined,
    signal
  );

  const parsed = parseJsonLoose(response);
  if (!Array.isArray(parsed)) return [];

  const items: MemoryProposalInput[] = [];
  for (const candidate of parsed.slice(0, MAX_ITEMS)) {
    const result = ExtractionItemSchema.safeParse(candidate);
    if (result.success) items.push(result.data);
  }
  return items;
}
