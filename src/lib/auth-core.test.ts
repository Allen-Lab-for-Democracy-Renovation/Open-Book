import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  hashPassword,
  hashToken,
  isValidEmail,
  normalizeEmail,
  validatePassword,
  verifyPassword,
} from "./auth-core";

test("passwords round-trip and reject wrong or malformed hashes", () => {
  const stored = hashPassword("correct horse battery");
  assert.equal(verifyPassword("correct horse battery", stored), true);
  assert.equal(verifyPassword("wrong password here", stored), false);
  assert.equal(verifyPassword("anything", "not-a-hash"), false);
  assert.equal(verifyPassword("anything", "salt:abcd"), false);
});

test("password rules are length-only", () => {
  assert.match(validatePassword("short") ?? "", /at least 12/);
  assert.equal(validatePassword("twelve chars"), null);
  assert.match(validatePassword("x".repeat(129)) ?? "", /at most 128/);
  assert.equal(validatePassword(undefined), "Password is required");
});

test("session tokens are stored as their SHA-256", () => {
  assert.equal(hashToken("abc"), createHash("sha256").update("abc").digest("hex"));
});

test("emails are trimmed, lowercased and sanity-checked", () => {
  assert.equal(normalizeEmail("  Jane.Doe@Town.GOV "), "jane.doe@town.gov");
  assert.equal(normalizeEmail(42), "");
  assert.equal(isValidEmail("jane@town.gov"), true);
  assert.equal(isValidEmail("jane@town"), false);
  assert.equal(isValidEmail("not an email"), false);
});

test("people are pending until they set a password", async () => {
  // people.ts imports the Prisma client, which needs a URL to construct (it
  // never connects here).
  process.env.DATABASE_URL ||= "postgresql://unused@localhost/unused";
  const { isPending, serializePerson } = await import("./people");
  const base = {
    role: "staff" as const,
    id: "1",
    email: "a@town.gov",
    name: null,
    department: null,
    createdAt: new Date(),
  };

  assert.equal(isPending({ passwordHash: null }), true);
  assert.equal(serializePerson({ ...base, passwordHash: null, joinedAt: null }).status, "pending");
  assert.equal(serializePerson({ ...base, passwordHash: null, joinedAt: new Date() }).status, "reset");
  assert.equal(serializePerson({ ...base, passwordHash: "s:h", joinedAt: new Date() }).status, "active");
});
