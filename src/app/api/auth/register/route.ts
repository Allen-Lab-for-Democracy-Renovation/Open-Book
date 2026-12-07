import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword, isValidEmail, normalizeEmail, validatePassword } from "@/lib/auth-core";
import { RATE_LIMIT_WINDOW_MS, clientIp, rateLimit } from "@/lib/rate-limit";
import { createSession, setSessionCookie } from "@/lib/auth";

// Creates the portal's FIRST admin and signs them in. Everyone after that is
// added to the list on the Users page and sets up their account at sign-in.
// Set OPENBOOK_ADMIN_EMAIL to allow only that address to claim the first
// account.

export async function GET() {
  return NextResponse.json({ open: (await prisma.adminUser.count()) === 0 });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const email = normalizeEmail(body.email);
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const password = body.password;

  if (!email || !name || !password) {
    return NextResponse.json({ error: "All fields are required" }, { status: 400 });
  }
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
  }
  const passwordError = validatePassword(password);
  if (passwordError) {
    return NextResponse.json({ error: passwordError }, { status: 400 });
  }

  const allowed = normalizeEmail(process.env.OPENBOOK_ADMIN_EMAIL);
  if (allowed && email !== allowed) {
    return NextResponse.json(
      { error: "This portal only accepts its first admin account from the address configured by your IT department." },
      { status: 403 }
    );
  }

  if (!(await rateLimit(`register:ip:${clientIp(request)}`, 10, RATE_LIMIT_WINDOW_MS))) {
    return NextResponse.json({ error: "Too many attempts. Please wait and try again." }, { status: 429 });
  }

  // Serializable, so two people submitting at once can't both become the
  // first admin.
  const user = await prisma.$transaction(
    async (tx) => {
      if ((await tx.adminUser.count()) > 0) return null;
      return tx.adminUser.create({
        data: { email, name, passwordHash: hashPassword(password), joinedAt: new Date() },
      });
    },
    { isolationLevel: "Serializable" }
  );

  if (!user) {
    return NextResponse.json(
      { error: "Registration is closed. Ask an existing admin to add you." },
      { status: 403 }
    );
  }

  await setSessionCookie(await createSession(user.id));
  return NextResponse.json({ email: user.email }, { status: 201 });
}
