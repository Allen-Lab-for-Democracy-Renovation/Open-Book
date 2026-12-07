import { NextResponse } from "next/server";
import { createSession, setSessionCookie } from "@/lib/auth";
import { createStaffSession, setStaffSessionCookie } from "@/lib/staff-auth";
import { RATE_LIMIT_WINDOW_MS, clientIp, rateLimit } from "@/lib/rate-limit";
import type { Role } from "@/lib/people";

/** Starts a session for the person and says where to send them. */
export async function signIn(role: Role, userId: string) {
  if (role === "admin") {
    await setSessionCookie(await createSession(userId));
    return "/admin/setup";
  }
  await setStaffSessionCookie(await createStaffSession(userId));
  return "/staff";
}

/** Per-IP and per-email limits shared by the sign-in endpoints. */
export async function signInRateLimit(request: Request, action: string, email: string) {
  const [ipOk, emailOk] = await Promise.all([
    rateLimit(`${action}:ip:${clientIp(request)}`, 30, RATE_LIMIT_WINDOW_MS),
    rateLimit(`${action}:email:${email}`, 10, RATE_LIMIT_WINDOW_MS),
  ]);
  if (ipOk && emailOk) return null;
  return NextResponse.json(
    { error: "Too many attempts. Please wait 15 minutes and try again." },
    { status: 429 }
  );
}
