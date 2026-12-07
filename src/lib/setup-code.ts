// One-time codes an admin gives someone so they can choose a password: when
// they're first added, and after a password reset. Knowing someone's email
// isn't enough to claim their account; you also need the code.
//
// Codes are 8 characters from an alphabet without look-alikes (no 0/O, 1/I/L),
// shown as XXXX-XXXX. Only a SHA-256 of the normalized code is stored.

import { createHash, randomInt } from "crypto";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const SETUP_CODE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Uppercases and drops spaces and dashes, so "k7mq 42tp" matches "K7MQ-42TP". */
export function normalizeSetupCode(code: unknown): string {
  return typeof code === "string" ? code.toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
}

export function hashSetupCode(code: string): string {
  return createHash("sha256").update(normalizeSetupCode(code)).digest("hex");
}

/** A new code, the hash to store, and when it stops working. */
export function generateSetupCode() {
  let raw = "";
  for (let i = 0; i < 8; i++) raw += ALPHABET[randomInt(ALPHABET.length)];
  const code = `${raw.slice(0, 4)}-${raw.slice(4)}`;
  return {
    code,
    setupCodeHash: hashSetupCode(code),
    setupCodeExpiresAt: new Date(Date.now() + SETUP_CODE_TTL_MS),
  };
}

/** Whether `code` matches the stored hash and hasn't expired. */
export function setupCodeMatches(
  code: unknown,
  stored: { setupCodeHash: string | null; setupCodeExpiresAt: Date | null },
  now = new Date()
): boolean {
  if (!stored.setupCodeHash || !stored.setupCodeExpiresAt || stored.setupCodeExpiresAt <= now) {
    return false;
  }
  const normalized = normalizeSetupCode(code);
  return normalized.length === 8 && hashSetupCode(normalized) === stored.setupCodeHash;
}
