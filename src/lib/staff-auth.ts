import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { hashToken } from "@/lib/auth-core";

const SESSION_COOKIE = "openbook_staff_session";
const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

export async function createStaffSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await prisma.staffSession.create({
    data: {
      token: hashToken(token),
      userId,
      expiresAt: new Date(Date.now() + SESSION_MAX_AGE * 1000),
    },
  });
  return token;
}

export async function getStaffSession(token: string): Promise<{ userId: string } | null> {
  const session = await prisma.staffSession.findUnique({ where: { token: hashToken(token) } });
  if (!session) return null;
  if (new Date() > session.expiresAt) {
    await prisma.staffSession.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  return { userId: session.userId };
}

export async function deleteStaffSession(token: string): Promise<void> {
  await prisma.staffSession.delete({ where: { token: hashToken(token) } }).catch(() => {});
}

export async function setStaffSessionCookie(token: string) {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: SESSION_MAX_AGE,
    path: "/",
  });
}

export async function clearStaffSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export async function getStaffSessionFromCookie(): Promise<{ userId: string } | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return getStaffSession(token);
}

export async function getCurrentStaff() {
  const session = await getStaffSessionFromCookie();
  if (!session) return null;
  const user = await prisma.staffUser.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      email: true,
      name: true,
      department: true,
      townId: true,
      passwordHash: true,
      town: {
        select: { id: true, name: true, slug: true, primaryColor: true },
      },
    },
  });
  if (!user || !user.passwordHash) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name ?? user.email,
    department: user.department,
    townId: user.townId,
    town: user.town,
  };
}
