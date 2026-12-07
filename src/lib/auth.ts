import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hashToken } from "@/lib/auth-core";

const SESSION_COOKIE = "openbook_session";
const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await prisma.session.create({
    data: {
      token: hashToken(token),
      userId,
      expiresAt: new Date(Date.now() + SESSION_MAX_AGE * 1000),
    },
  });
  return token;
}

export async function getSession(token: string): Promise<{ userId: string } | null> {
  const session = await prisma.session.findUnique({ where: { token: hashToken(token) } });
  if (!session) return null;
  if (new Date() > session.expiresAt) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  return { userId: session.userId };
}

export async function deleteSession(token: string): Promise<void> {
  await prisma.session.delete({ where: { token: hashToken(token) } }).catch(() => {});
}

export async function setSessionCookie(token: string) {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: SESSION_MAX_AGE,
    path: "/",
  });
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export async function getSessionFromCookie(): Promise<{ userId: string } | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return getSession(token);
}

export async function getCurrentUser() {
  const session = await getSessionFromCookie();
  if (!session) return null;
  const user = await prisma.adminUser.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, name: true, passwordHash: true },
  });
  // A session only exists after setup, but a password reset since then
  // clears passwordHash and should end access.
  if (!user || !user.passwordHash) return null;
  return { id: user.id, email: user.email, name: user.name ?? user.email };
}

/**
 * Guard for API routes: returns the current admin user, or a 401
 * NextResponse to return immediately if there is no valid session.
 *
 * Usage:
 *   const admin = await requireAdmin();
 *   if (admin instanceof NextResponse) return admin;
 */
export async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return user;
}
