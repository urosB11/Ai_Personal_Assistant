import { BlockEnvelopeSchema, type StructuredBlock } from "./blocks.js";

export type ParsedResponse = {
  /** Response text with the structured envelope removed. */
  text: string;
  blocks: StructuredBlock[];
};

const FENCE_OPEN = "```json";

function indexOfFenceOpen(raw: string): number {
  return raw.toLowerCase().lastIndexOf(FENCE_OPEN);
}

/**
 * Splits a model answer into plain text and validated structured blocks.
 *
 * - No fence: the whole answer is text.
 * - Valid envelope: the fence is stripped from the text and its blocks are
 *   returned after Zod validation.
 * - JSON that fails schema validation: the fence is dropped (never shown raw)
 *   and the text is kept.
 * - Truncated fence (streaming cut mid-JSON): the dangling fence is dropped.
 * - Malformed JSON inside a closed fence: text is kept untouched.
 */
export function parseStructuredResponse(raw: string): ParsedResponse {
  const text = raw.trim();
  const open = indexOfFenceOpen(text);
  if (open < 0) return { text, blocks: [] };

  const close = text.indexOf("```", open + FENCE_OPEN.length);
  const candidate = text.slice(open + FENCE_OPEN.length);
  const fenceContent = (close >= 0 ? text.slice(open + FENCE_OPEN.length, close) : candidate).trim();
  const leadingText = text.slice(0, open).trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(fenceContent);
  } catch {
    // Unparseable JSON: if the fence never closed the stream was truncated,
    // so drop it; otherwise keep the answer untouched.
    if (close < 0) return { text: leadingText, blocks: [] };
    return { text, blocks: [] };
  }

  const envelope = BlockEnvelopeSchema.safeParse(parsed);
  if (!envelope.success) {
    // Structurally invalid panel: show the prose, never the raw JSON.
    return { text: leadingText, blocks: [] };
  }

  return { text: leadingText, blocks: envelope.data.blocks };
}
