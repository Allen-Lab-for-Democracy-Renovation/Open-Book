import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { getStaffSession } from "@/lib/staff-auth";

// Pages under /admin and /staff that anyone can open: the old sign-in
// addresses (they redirect to /login) and first-admin registration. API
// routes check sign-in themselves.
const PUBLIC_PAGES = new Set([
  "/admin/login",
  "/admin/register",
  "/staff/login",
  "/staff/register",
  "/staff/join",
]);

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PAGES.has(pathname)) return NextResponse.next();

  const signedIn = pathname.startsWith("/admin")
    ? await hasSession(request.cookies.get("openbook_session")?.value, getSession)
    : await hasSession(request.cookies.get("openbook_staff_session")?.value, getStaffSession);

  return signedIn ? NextResponse.next() : NextResponse.redirect(new URL("/login", request.url));
}

async function hasSession(token: string | undefined, lookup: (token: string) => Promise<unknown>) {
  return Boolean(token && (await lookup(token)));
}

export const config = {
  matcher: ["/admin/:path*", "/staff/:path*"],
};
