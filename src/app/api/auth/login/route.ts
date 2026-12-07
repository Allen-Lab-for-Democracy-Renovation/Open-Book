import { NextResponse } from "next/server";
import { normalizeEmail, verifyPassword } from "@/lib/auth-core";
import { findPerson } from "@/lib/people";
import { signIn, signInRateLimit } from "@/lib/sign-in";

/** Sign in for admins and staff alike; the account type decides where they land. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !password) {
    return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
  }

  const limited = await signInRateLimit(request, "login", email);
  if (limited) return limited;

  const person = await findPerson(email);
  if (!person || !person.passwordHash || !verifyPassword(password, person.passwordHash)) {
    return NextResponse.json({ error: "Incorrect email or password" }, { status: 401 });
  }

  return NextResponse.json({ redirect: await signIn(person.role, person.id) });
}
