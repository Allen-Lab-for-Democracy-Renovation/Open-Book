import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

type Params = { params: Promise<{ role: string; id: string }> };

/**
 * Removes someone from the list, ending their access. An admin can remove
 * themselves, but the portal always keeps at least one admin who has set up
 * their account. A removed staff member's capital requests stay on record.
 */
export async function DELETE(_request: Request, { params }: Params) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;

  const { role, id } = await params;

  if (role === "staff") {
    const deleted = await prisma.staffUser.deleteMany({ where: { id } });
    if (deleted.count === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ success: true, self: false });
  }

  if (role !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const result = await prisma.$transaction(
    async (tx) => {
      if (!(await tx.adminUser.findUnique({ where: { id } }))) return "not-found" as const;
      const othersActive = await tx.adminUser.count({
        where: { id: { not: id }, passwordHash: { not: null } },
      });
      if (othersActive === 0) return "last" as const;
      await tx.adminUser.delete({ where: { id } });
      return "ok" as const;
    },
    { isolationLevel: "Serializable" }
  );

  if (result === "not-found") return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (result === "last") {
    return NextResponse.json(
      { error: "OpenBook needs at least one admin who has signed in. Add another admin and wait for them to sign in first." },
      { status: 409 }
    );
  }
  return NextResponse.json({ success: true, self: id === admin.id });
}
