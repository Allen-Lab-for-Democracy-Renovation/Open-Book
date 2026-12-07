-- One-time setup codes: choosing a password (first sign-in, or after a
-- reset) needs the code an admin gave the person, not just their email.
-- People already pending need an admin to create a code for them.
ALTER TABLE "AdminUser" ADD COLUMN "setupCodeHash" TEXT,
                        ADD COLUMN "setupCodeExpiresAt" TIMESTAMP(3);
ALTER TABLE "StaffUser" ADD COLUMN "setupCodeHash" TEXT,
                        ADD COLUMN "setupCodeExpiresAt" TIMESTAMP(3);
