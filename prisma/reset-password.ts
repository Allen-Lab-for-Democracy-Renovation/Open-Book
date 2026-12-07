// Lets IT reset an OpenBook password from the command line, for when the
// only admin is locked out:
//
//   npm run reset-password -- someone@yourtown.gov
//
// The password is cleared and the person is signed out. The next time they
// sign in with that email, they choose a new password.
import "./load-env";
import { prisma } from "../src/lib/db.js";

async function main() {
  const email = (process.argv[2] || "").trim().toLowerCase();
  if (!email) {
    console.error("Usage: npm run reset-password -- someone@yourtown.gov");
    process.exit(1);
  }

  const admin = await prisma.adminUser.findUnique({ where: { email } });
  if (admin) {
    await prisma.$transaction([
      prisma.adminUser.update({ where: { id: admin.id }, data: { passwordHash: null } }),
      prisma.session.deleteMany({ where: { userId: admin.id } }),
    ]);
    console.log(`Reset ${email} (admin). They choose a new password at their next sign-in.`);
    return;
  }

  const staff = await prisma.staffUser.findUnique({ where: { email } });
  if (staff) {
    await prisma.$transaction([
      prisma.staffUser.update({ where: { id: staff.id }, data: { passwordHash: null } }),
      prisma.staffSession.deleteMany({ where: { userId: staff.id } }),
    ]);
    console.log(`Reset ${email} (staff). They choose a new password at their next sign-in.`);
    return;
  }

  console.error(`No OpenBook account uses ${email}.`);
  process.exit(1);
}

main().finally(() => prisma.$disconnect());
