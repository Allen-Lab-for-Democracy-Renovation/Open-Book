import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

/**
 * Resets someone's password: it's cleared and they're signed out everywhere.
 * Next time they sign in with their email, they choose a new one.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ role: string; id: string }> }
) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;

  const { role, id } = await params;
  if (role === "admin" && id === admin.id) {
    return NextResponse.json({ error: "You can't reset your own password here." }, { status: 400 });
  }

  let updated = 0;
  if (role === "admin") {
    [{ count: updated }] = await prisma.$transaction([
      prisma.adminUser.updateMany({ where: { id, passwordHash: { not: null } }, data: { passwordHash: null } }),
      prisma.session.deleteMany({ where: { userId: id } }),
    ]);
  } else if (role === "staff") {
    [{ count: updated }] = await prisma.$transaction([
      prisma.staffUser.updateMany({ where: { id, passwordHash: { not: null } }, data: { passwordHash: null } }),
      prisma.staffSession.deleteMany({ where: { userId: id } }),
    ]);
  }

  if (updated === 0) {
    return NextResponse.json({ error: "Not found, or they haven't set a password yet." }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}
