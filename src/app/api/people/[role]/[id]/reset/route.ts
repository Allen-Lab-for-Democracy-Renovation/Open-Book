import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { generateSetupCode } from "@/lib/setup-code";

/**
 * Gives someone a new one-time code and returns it for the admin to pass on.
 * For someone who has already set up their account, this is "Reset password":
 * their password is cleared and they're signed out everywhere. For someone
 * still pending, it replaces a lost or expired code.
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

  const { code, ...codeFields } = generateSetupCode();
  const data = { passwordHash: null, ...codeFields };

  let updated = 0;
  if (role === "admin") {
    [{ count: updated }] = await prisma.$transaction([
      prisma.adminUser.updateMany({ where: { id }, data }),
      prisma.session.deleteMany({ where: { userId: id } }),
    ]);
  } else if (role === "staff") {
    [{ count: updated }] = await prisma.$transaction([
      prisma.staffUser.updateMany({ where: { id }, data }),
      prisma.staffSession.deleteMany({ where: { userId: id } }),
    ]);
  }

  if (updated === 0) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ setupCode: code, codeExpiresAt: codeFields.setupCodeExpiresAt });
}
