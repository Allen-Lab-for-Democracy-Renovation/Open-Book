// Lets IT reset an OpenBook password from the command line, for when the
// only admin is locked out:
//
//   npm run reset-password -- someone@yourtown.gov
//
// The password is cleared, the person is signed out, and a one-time reset
// code is printed. They sign in with their email and that code to choose a
// new password.
import "./load-env";
import { prisma } from "../src/lib/db.js";
import { generateSetupCode } from "../src/lib/setup-code.js";

async function main() {
  const email = (process.argv[2] || "").trim().toLowerCase();
  if (!email) {
    console.error("Usage: npm run reset-password -- someone@yourtown.gov");
    process.exit(1);
  }

  const { code, ...codeFields } = generateSetupCode();
  const data = { passwordHash: null, ...codeFields };

  const admin = await prisma.adminUser.findUnique({ where: { email } });
  const staff = admin ? null : await prisma.staffUser.findUnique({ where: { email } });
  if (admin) {
    await prisma.$transaction([
      prisma.adminUser.update({ where: { id: admin.id }, data }),
      prisma.session.deleteMany({ where: { userId: admin.id } }),
    ]);
  } else if (staff) {
    await prisma.$transaction([
      prisma.staffUser.update({ where: { id: staff.id }, data }),
      prisma.staffSession.deleteMany({ where: { userId: staff.id } }),
    ]);
  } else {
    console.error(`No OpenBook account uses ${email}.`);
    process.exit(1);
  }

  console.log(`Reset ${email}. Give them this reset code: ${code}`);
  console.log(`They sign in at /login with their email and the code. It works once and expires in 7 days.`);
}

main().finally(() => prisma.$disconnect());
