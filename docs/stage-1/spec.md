# Stage 1: access and audit foundation

When stage 1 is done, an Administrator can create companies and invite people. Each person can sign in and see only their companies, and every action is recorded.

## Screens

| Path | Who | Purpose |
| --- | --- | --- |
| `/sign-in` | Everyone | Email and password |
| `/forgot-password`, `/reset-password` | Everyone | Password recovery |
| `/invite/[token]` | Invited person | Set name and password |
| `/privacy` | Everyone | Privacy notice |
| `/` | Signed in | Companies the person can access |
| `/w/[workspaceId]` | Members, Administrators | Company home with an empty state |
| `/account` | Signed in | Change own password |
| `/admin/companies` | Administrator | List, create, edit, archive, restore |
| `/admin/people` | Administrator | List, change role and access, deactivate, reactivate |
| `/admin/invitations` | Administrator | List, create, resend, revoke |

The signed-in area has a left sidebar with the company list, and an administration section for Administrators. It must work on desktop and phone, by keyboard, and with loading, empty and error states.

There is no audit screen in this stage. Tests check the entries.

## Behavior

### Invitations

- An invitation has an email, a role and companies. Administrators need no company; other roles need at least one.
- The link holds a random 32-byte token. The database stores only its SHA-256 hash.
- It expires after 7 days and works once, even if submitted twice at the same moment.
- Resending creates a new token and expiry, so the old link stops working.
- If the email already has an account, the form says so and points to People. If it has a pending invitation, the form offers to resend it.
- The email goes out after the invitation is saved. If sending fails, the invitation stays, shows **Failed**, and can be resent.
- An invalid, expired, used or revoked link shows the same message, with no detail about which.
- Accepting creates the account, access and audit entry in one transaction, then signs the person in.

### Sign-in

- Passwords have 12 to 128 characters.
- Wrong password, unknown email and deactivated account show the same message.
- Repeated attempts are limited. Counters are stored in the database because Vercel runs several instances.
- Password recovery always shows the same confirmation, whether or not the email exists.
- Resetting a password ends all of the person's sessions.

### Companies

- A company needs a unique name, ignoring upper and lower case, and a valid IANA time zone.
- Archiving hides it from Users and Technicals and keeps its data. It can be restored.

### People

- Rules are in `docs/04-permissions.md`, including protection of the last Administrator.
- Saving access changes writes one audit entry per company added or removed.

### Daily job

`GET /api/cron/maintenance` requires `Authorization: Bearer <CRON_SECRET>` and calls `runMaintenance()`. It creates future partitions and removes views older than 12 months. Running it twice is harmless.

## Not in stage 1

Boards, tickets, comments, files, live updates, notifications, SLA, dashboards, audit panel, email change, two-factor sign-in, social sign-in, dark mode.

## Done when

- [x] A person without an invitation cannot create an account.
- [x] A User or Technical cannot reach another company's data, even by calling the server directly.
- [x] A data change is rolled back when its audit entry cannot be written.
- [x] The application's database roles cannot edit or delete audit entries.
- [x] Every action in `docs/05-audit-log.md` has a test that finds its entry.
- [x] The full test suite passes on plain Postgres.
- [x] Merging to `main` runs tests and migrations, then deploys to production.
- [x] The first Administrator can sign in to production and invite someone who receives the email.

Evidence is in `verification.md`.
