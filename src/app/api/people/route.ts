import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { isValidEmail, normalizeEmail } from "@/lib/auth-core";
import { findPerson, serializePerson } from "@/lib/people";
import { generateSetupCode } from "@/lib/setup-code";

/** Everyone on the list, admins first. */
export async function GET() {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;

  const town = await prisma.town.findFirst({ select: { id: true } });
  const [admins, staff] = await Promise.all([
    prisma.adminUser.findMany({ orderBy: { createdAt: "asc" } }),
    town
      ? prisma.staffUser.findMany({ where: { townId: town.id }, orderBy: { createdAt: "asc" } })
      : Promise.resolve([]),
  ]);

  return NextResponse.json({
    currentUserId: admin.id,
    people: [
      ...admins.map((a) => serializePerson({ role: "admin", department: null, ...a })),
      ...staff.map((s) => serializePerson({ role: "staff", ...s })),
    ],
  });
}

/**
 * Adds an email to the list and returns a one-time setup code for the admin
 * to give that person. The code is shown only in this response.
 */
export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;

  const body = await request.json().catch(() => ({}));
  const email = normalizeEmail(body.email);
  const role = body.role === "admin" || body.role === "staff" ? body.role : null;
  const department =
    role === "staff" && typeof body.department === "string" && body.department.trim()
      ? body.department.trim().slice(0, 100)
      : null;

  if (!email || !isValidEmail(email)) {
    return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
  }
  if (!role) {
    return NextResponse.json({ error: "Choose a role: admin or staff" }, { status: 400 });
  }

  const town = await prisma.town.findFirst();
  if (!town) {
    return NextResponse.json(
      { error: "Set up your town on the Settings page before adding people." },
      { status: 400 }
    );
  }

  const domains = town.allowedDomains
    .split(",")
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
  if (domains.length > 0 && !domains.includes(email.split("@")[1])) {
    return NextResponse.json(
      { error: `Only these email domains can be added: ${domains.map((d) => "@" + d).join(", ")}` },
      { status: 400 }
    );
  }

  if (await findPerson(email)) {
    return NextResponse.json({ error: `${email} is already on the list.` }, { status: 409 });
  }

  const { code, ...codeFields } = generateSetupCode();
  const person =
    role === "admin"
      ? serializePerson({
          role,
          department: null,
          ...(await prisma.adminUser.create({ data: { email, ...codeFields } })),
        })
      : serializePerson({
          role,
          ...(await prisma.staffUser.create({ data: { email, department, townId: town.id, ...codeFields } })),
        });

  return NextResponse.json({ person, setupCode: code }, { status: 201 });
}
