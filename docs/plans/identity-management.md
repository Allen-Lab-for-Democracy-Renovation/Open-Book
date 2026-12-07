# Identity management

Branch: `fix/identity-management`.

## Why

Before this branch, invite and reset links never expired, admins typed staff passwords and emailed them in plain text, any signed-in admin could create another admin with a password, passwords could be 6 characters, sign-in wasn't rate limited, session tokens were stored raw, and a dev-login backdoor (`/api/dev-login`, password `devdevdev`) was guarded only by `NODE_ENV`.

## Design

**OpenBook never sends email.** An admin maintains the list of people who may use it.

- **First admin.** `/admin/register` works only while there are no admins, and signs the person in. `OPENBOOK_ADMIN_EMAIL` (optional, set at deploy) restricts it to one address.
- **Adding people.** On the Users page an admin adds an email as **admin** or **staff** (optional department). OpenBook shows the admin a one-time **setup code** (8 characters, like `K7MQ-42TP`, valid 7 days) to pass on in person or by message. The person shows as **Pending**. The town's allowed-domains list applies.
- **First sign-in.** One sign-in page, `/login`, for everyone. Step 1 is the email. If it's on the list and pending, step 2 asks for the code, name, password (and department, for staff); the person is then **On platform** and their details show on the Users page. If they're already set up, step 2 asks for the password. If the email isn't on the list, the page says to ask an admin. The old `/admin/login`, `/staff/login`, `/staff/register` and `/staff/join` addresses redirect to `/login`.
- **Reset password.** An admin clears someone's password, which signs them out and gives the admin a **reset code** (the list shows **Password reset**). The person clicks **Forgot password?**, enters the code, and chooses a new password. There is no self-service reset. If the only admin is locked out, IT runs `npm run reset-password -- email`, which prints a code.
- **Removing people.** Ends their access immediately. An admin can remove themselves, but OpenBook keeps at least one admin who has signed in. A removed staff member's capital requests stay, marked "Removed user".

**Why codes.** Emails aren't verified, so without a code, whoever first signed in with a pending email (or one just reset) could claim that account. With a code, knowing someone's email isn't enough. Codes are single-use, expire, are stored only as a SHA-256 hash, and guessing is rate limited.

**Also:** passwords are 12 to 128 characters with no composition rules (NIST SP 800-63B); only a SHA-256 of each session token is stored; sign-in, first-time setup and the email check are rate limited per IP and per email (database-backed, so limits hold across serverless instances); the dev-login endpoint, its buttons and the accounts it created are gone.

## Data

`AdminUser` and `StaffUser` have nullable `name` and `passwordHash` (null = pending) a `joinedAt` timestamp (first setup), and a hashed one-time code with its expiry, so a pending person is just a row with an email and a code. `RateLimit` holds the counters.

Migration `20261204120000_people_list`: lowercases emails (skipping collisions); deletes the dev-login accounts; deletes all sessions (tokens are now hashed, so everyone signs in once more); drops the verification and reset token columns and `emailVerified`; makes name and password nullable and sets `joinedAt` for existing accounts; turns unused staff invites into pending people and drops `StaffInvite`; adds `RateLimit`. `20261207120000_setup_codes` adds the code columns; anyone already pending needs **New code** from an admin.

## Testing

`npm test` covers password hashing and rules, session-token hashing, email normalization and pending/active status. The flows were checked end to end against a local Postgres, including migrating a database with existing admins, staff and invites.
