// The list of people allowed to use OpenBook. An admin adds an email (as an
// admin or staff member) and gives the person a one-time setup code; the
// person becomes active the first time they sign in with it and choose a name
// and password.

import { prisma } from "@/lib/db";

export type Role = "admin" | "staff";

export interface Person {
  role: Role;
  id: string;
  email: string;
  name: string | null;
  department: string | null;
  passwordHash: string | null;
  joinedAt: Date | null;
  setupCodeHash: string | null;
  setupCodeExpiresAt: Date | null;
  createdAt: Date;
}

/** Pending until they've set a password (first time, or after a reset). */
export function isPending(person: { passwordHash: string | null }) {
  return person.passwordHash === null;
}

/**
 * The person on the list with this (normalized) email. If an email is on both
 * lists, which only older data can have, the admin account wins.
 */
export async function findPerson(email: string): Promise<Person | null> {
  const admin = await prisma.adminUser.findUnique({ where: { email } });
  if (admin) return { role: "admin", department: null, ...admin };
  const staff = await prisma.staffUser.findUnique({ where: { email } });
  if (staff) return { role: "staff", ...staff };
  return null;
}

/** Shape sent to the admin Users page. Never includes the code itself. */
export function serializePerson(person: Person, now = new Date()) {
  const pending = isPending(person);
  return {
    role: person.role,
    id: person.id,
    email: person.email,
    name: person.name,
    department: person.department,
    status: pending ? (person.joinedAt ? "reset" : "pending") : "active",
    // Only meaningful while pending: when their code stops working, or null
    // if they have no usable code and the admin needs to make a new one.
    codeExpiresAt:
      pending && person.setupCodeHash && person.setupCodeExpiresAt && person.setupCodeExpiresAt > now
        ? person.setupCodeExpiresAt
        : null,
    joinedAt: person.joinedAt,
    createdAt: person.createdAt,
  };
}

export type PersonSummary = ReturnType<typeof serializePerson>;
