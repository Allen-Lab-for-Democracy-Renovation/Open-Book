-- Accounts are now created from a list of emails an admin maintains. A person
-- on the list chooses their name and password the first time they sign in.
-- Also: hashed session tokens, sign-in rate limits, and removal of the
-- dev-login accounts.

-- 1. Store emails lowercased. Skip any row whose lowercased email is already
--    taken, so this can never fail on a unique constraint.
UPDATE "AdminUser" a SET "email" = lower(a."email")
WHERE a."email" <> lower(a."email")
  AND NOT EXISTS (SELECT 1 FROM "AdminUser" b WHERE b."email" = lower(a."email"));

UPDATE "StaffUser" a SET "email" = lower(a."email")
WHERE a."email" <> lower(a."email")
  AND NOT EXISTS (SELECT 1 FROM "StaffUser" b WHERE b."email" = lower(a."email"));

-- 2. Remove the accounts the dev-login buttons created. Capital requests they
--    submitted stay, with the submitter cleared (ON DELETE SET NULL).
DELETE FROM "AdminUser" WHERE "email" = 'dev-admin@openbook.test';
DELETE FROM "StaffUser" WHERE "email" = 'dev-staff@openbook.test';

-- 3. Session tokens are now stored hashed, so existing sessions can't be
--    matched. Everyone signs in again once.
DELETE FROM "Session";
DELETE FROM "StaffSession";

-- 4. Name and password are empty until a person's first sign-in. Existing
--    accounts have already joined. Email verification and emailed tokens are
--    gone.
ALTER TABLE "AdminUser" DROP COLUMN "verificationToken",
                        DROP COLUMN "emailVerified",
                        ALTER COLUMN "passwordHash" DROP NOT NULL,
                        ALTER COLUMN "name" DROP NOT NULL,
                        ADD COLUMN "joinedAt" TIMESTAMP(3);
UPDATE "AdminUser" SET "joinedAt" = "createdAt";

DROP INDEX "StaffUser_resetToken_key";
ALTER TABLE "StaffUser" DROP COLUMN "verificationToken",
                        DROP COLUMN "emailVerified",
                        DROP COLUMN "resetToken",
                        ALTER COLUMN "passwordHash" DROP NOT NULL,
                        ALTER COLUMN "name" DROP NOT NULL,
                        ADD COLUMN "joinedAt" TIMESTAMP(3);
UPDATE "StaffUser" SET "joinedAt" = "createdAt";

-- 5. Unused staff invites become pending people on the list, so nobody who
--    was invited loses their place. Invite links themselves no longer exist.
INSERT INTO "StaffUser" ("id", "townId", "email", "createdAt")
SELECT DISTINCT ON (lower(i."email")) i."id", i."townId", lower(i."email"), i."createdAt"
FROM "StaffInvite" i
WHERE i."used" = false
  AND NOT EXISTS (SELECT 1 FROM "StaffUser" s WHERE s."email" = lower(i."email"))
ORDER BY lower(i."email"), i."createdAt" DESC;

DROP TABLE "StaffInvite";

-- Unused leftover from an earlier invite-code design.
ALTER TABLE "Town" DROP COLUMN "inviteCode";

-- 6. Rate-limit counters for the sign-in endpoints.
CREATE TABLE "RateLimit" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "resetAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key")
);
