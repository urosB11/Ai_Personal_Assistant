import { randomInt, timingSafeEqual } from "node:crypto";

/**
 * Pairing code shared by the WebSocket voice session and the authenticated
 * HTTP endpoints (memory). Generated at startup unless PIERCE_PAIRING_CODE
 * is set in backend/.env.
 */
const PAIRING_CODE = process.env.PIERCE_PAIRING_CODE ?? randomInt(100_000, 1_000_000).toString();

export function getLocalPairingCode(): string {
  return PAIRING_CODE;
}

/** Constant-time comparison so the pairing code cannot be probed by timing. */
export function matchesPairingCode(candidate: string): boolean {
  const expected = Buffer.from(PAIRING_CODE);
  const provided = Buffer.from(candidate);
  if (expected.length !== provided.length) return false;
  return timingSafeEqual(expected, provided);
}
