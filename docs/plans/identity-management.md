# Identity management

Branch: `fix/identity-management`.

## Why

Before this branch, invite and reset links never expired, admins typed staff passwords and emailed them in plain text, any signed-in admin could create another admin with a password, passwords could be 6 characters, sign-in wasn't rate limited, session tokens were stored raw, and a dev-login backdoor (`/api/dev-login`, password `devdevdev`) was guarded only by `NODE_ENV`.

## Design

**OpenBook never sends email.** An admin maintains the list of people who may use it.

- **First admin.** `/admin/register` works only while there are no admins, and signs the person in. `OPENBOOK_ADMIN_EMAIL` (optional, set at deploy) restricts it to one address.
- **Adding people.** On the Users page an admin adds an email as **admin** or **staff** (optional department). The person shows as **Pending**. The town's allowed-domains list applies.
- **First sign-in.** One sign-in page, `/login`, for everyone. Step 1 is the email. If it's on the list and pending, step 2 asks for name, password (and department, for staff); the person is then **On platform** and their details show on the Users page. If they're already set up, step 2 asks for the password. If the email isn't on the list, the page says to ask an admin. The old `/admin/login`, `/staff/login`, `/staff/register` and `/staff/join` addresses redirect to `/login`.
- **Reset password.** An admin clears someone's password (the list shows **Password reset**) and they're signed out; at next sign-in they choose a new one. If the only admin is locked out, IT runs `npm run reset-password -- email`.
- **Removing people.** Ends their access immediately. An admin can remove themselves, but OpenBook keeps at least one admin who has signed in. A removed staff member's capital requests stay, marked "Removed user".

**Trade-off we accepted.** Emails aren't verified, so whoever first signs in with a pending email claims that account. The list is the protection: admins add people shortly before they sign in, can see who is still pending, and remove anyone who shouldn't be there.

**Also:** passwords are 12 to 128 characters with no composition rules (NIST SP 800-63B); only a SHA-256 of each session token is stored; sign-in, first-time setup and the email check are rate limited per IP and per email (database-backed, so limits hold across serverless instances); the dev-login endpoint, its buttons and the accounts it created are gone.

## Data

`AdminUser` and `StaffUser` have nullable `name` and `passwordHash` (null = pending) and a `joinedAt` timestamp (first setup), so a pending person is just a row with an email. `RateLimit` holds the counters.

Migration `20261204120000_people_list`: lowercases emails (skipping collisions); deletes the dev-login accounts; deletes all sessions (tokens are now hashed, so everyone signs in once more); drops the verification and reset token columns and `emailVerified`; makes name and password nullable and sets `joinedAt` for existing accounts; turns unused staff invites into pending people and drops `StaffInvite`; adds `RateLimit`.

## Testing

`npm test` covers password hashing and rules, session-token hashing, email normalization and pending/active status. The flows were checked end to end against a local Postgres, including migrating a database with existing admins, staff and invites.
