import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword, normalizeEmail, validatePassword } from "@/lib/auth-core";
import { findPerson } from "@/lib/people";
import { setupCodeMatches } from "@/lib/setup-code";
import { signIn, signInRateLimit } from "@/lib/sign-in";

const BAD_CODE =
  "That code isn't right, or it has expired. Ask your OpenBook administrator for a new one.";

// First sign-in, or sign-in after a password reset, for someone on the list.
// They need the one-time code their admin gave them; then they choose their
// name and password, and staff can set their department.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const email = normalizeEmail(body.email);
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
  const department = typeof body.department === "string" ? body.department.trim().slice(0, 100) : "";

  if (!email) {
    return NextResponse.json({ error: "Enter your email address" }, { status: 400 });
  }
  if (!body.code) {
    return NextResponse.json({ error: "Enter the code your administrator gave you" }, { status: 400 });
  }
  if (!name) {
    return NextResponse.json({ error: "Enter your name" }, { status: 400 });
  }
  const passwordError = validatePassword(body.password);
  if (passwordError) {
    return NextResponse.json({ error: passwordError }, { status: 400 });
  }

  // Limits guessing codes as well as passwords.
  const limited = await signInRateLimit(request, "setup", email);
  if (limited) return limited;

  const person = await findPerson(email);
  if (!person || person.passwordHash !== null || !setupCodeMatches(body.code, person)) {
    return NextResponse.json({ error: BAD_CODE }, { status: 400 });
  }

  const data = {
    name,
    passwordHash: hashPassword(body.password),
    joinedAt: person.joinedAt ?? new Date(),
    setupCodeHash: null,
    setupCodeExpiresAt: null,
  };
  // Matching on the code hash makes the code single-use even if two requests
  // race with it.
  const where = { id: person.id, passwordHash: null, setupCodeHash: person.setupCodeHash };
  const updated =
    person.role === "admin"
      ? await prisma.adminUser.updateMany({ where, data })
      : await prisma.staffUser.updateMany({
          where,
          data: { ...data, department: department || person.department },
        });

  if (updated.count === 0) {
    return NextResponse.json({ error: BAD_CODE }, { status: 400 });
  }

  return NextResponse.json({ redirect: await signIn(person.role, person.id) });
}
