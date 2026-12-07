import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword, normalizeEmail, validatePassword } from "@/lib/auth-core";
import { findPerson } from "@/lib/people";
import { signIn, signInRateLimit } from "@/lib/sign-in";

// First sign-in (or sign-in after a password reset) for someone on the list:
// they choose their name and password, and staff can set their department.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const email = normalizeEmail(body.email);
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
  const department = typeof body.department === "string" ? body.department.trim().slice(0, 100) : "";

  if (!email) {
    return NextResponse.json({ error: "Enter your email address" }, { status: 400 });
  }
  if (!name) {
    return NextResponse.json({ error: "Enter your name" }, { status: 400 });
  }
  const passwordError = validatePassword(body.password);
  if (passwordError) {
    return NextResponse.json({ error: passwordError }, { status: 400 });
  }

  const limited = await signInRateLimit(request, "setup", email);
  if (limited) return limited;

  const person = await findPerson(email);
  if (!person) {
    return NextResponse.json(
      { error: "This email isn't on the list. Ask an OpenBook administrator to add you." },
      { status: 404 }
    );
  }

  const data = {
    name,
    passwordHash: hashPassword(body.password),
    joinedAt: person.joinedAt ?? new Date(),
  };
  // Only succeeds while the account is still waiting for setup, so two
  // people racing for the same email can't both set the password.
  const updated =
    person.role === "admin"
      ? await prisma.adminUser.updateMany({ where: { id: person.id, passwordHash: null }, data })
      : await prisma.staffUser.updateMany({
          where: { id: person.id, passwordHash: null },
          data: { ...data, department: department || person.department },
        });

  if (updated.count === 0) {
    return NextResponse.json(
      { error: "This account is already set up. Sign in with your password." },
      { status: 409 }
    );
  }

  return NextResponse.json({ redirect: await signIn(person.role, person.id) });
}
