import { NextResponse } from "next/server";
import { normalizeEmail } from "@/lib/auth-core";
import { findPerson, isPending } from "@/lib/people";
import { signInRateLimit } from "@/lib/sign-in";

// First step of sign-in: is this email on the list, and has the person set
// up their account yet? Decides whether the page asks for a password or for
// first-time setup.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const email = normalizeEmail(body.email);
  if (!email) {
    return NextResponse.json({ error: "Enter your email address" }, { status: 400 });
  }

  const limited = await signInRateLimit(request, "check", email);
  if (limited) return limited;

  const person = await findPerson(email);
  if (!person) {
    return NextResponse.json({ status: "unknown" });
  }
  if (isPending(person)) {
    return NextResponse.json({
      status: "setup",
      // true when an admin reset their password, false the first time
      reset: person.joinedAt !== null,
      role: person.role,
      name: person.name,
      department: person.department,
    });
  }
  return NextResponse.json({ status: "password" });
}
