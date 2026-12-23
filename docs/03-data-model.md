# Data model

The full definition is `stage-1/reference/schema.prisma`, plus `stage-1/reference/security.sql`. After task T03 the source of truth is `prisma/`.

## Stage 1 tables

| Table | Holds |
| --- | --- |
| `user` | Name, email, the single role, deactivation date |
| `session`, `account`, `verification`, `rate_limit` | Better Auth data |
| `workspace` | Company name, time zone, archive date |
| `workspace_member` | Which Users and Technicals can access which company |
| `invitation`, `invitation_workspace` | Email, role, companies, expiry, hashed token |
| `audit_event` | Changes, sign-ins and denied access, kept forever |
| `activity_event` | Views and navigation, kept for 12 months |

## Rules

- A person has one role, the same in every company.
- Administrators access every company without a membership row. If someone becomes an Administrator, their memberships stay and apply again if the role changes back.
- Emails are stored in lowercase.
- People and companies are never deleted. People are deactivated; companies are archived.
- An archived company disappears for Users and Technicals. Administrators still see it.
- Every company-owned table added later carries `workspace_id` and gets row-level security in the same migration.
- Dates are stored as `timestamptz` and shown in the company's time zone.

## Database roles

| Role | Used by | Can |
| --- | --- | --- |
| Owner (`postgres` on Supabase) | Migrations and seed only | Everything |
| `itask_app` | Everything a signed-in person does | Only what row-level security allows. No access to passwords or sessions. Cannot update or delete audit rows |
| `itask_auth` | Better Auth and invitation acceptance | Manage sign-in tables. Cannot change an existing person's role |

Functions in the `app` schema do the few things a role cannot do directly: check identity, revoke sessions, create partitions and purge old views.

## Known traps

- **Supabase can expose the `public` schema through its Data API.** Every table has row-level security with no policy for Supabase's roles, and the Data API is switched off in setup.
- **Company names are unique ignoring case** through an index on `lower(name)`. Prisma cannot describe it, so it exists only in its migration.
- **Prisma cannot describe partitions.** `security.sql` rebuilds the two log tables as partitioned, keeping the names Prisma expects. Partitions live in the `partitions` schema.
- **Watch new migrations for unwanted changes.** If Prisma proposes altering or dropping a log table, stop: the schema and SQL have diverged.
- **`updateMany` returns a count of 0 when row-level security hides the row.** Services must check the count, or use `update`, which throws.
- **A missing monthly partition does not block writes.** Rows go to the default partition. The daily job creates partitions three months ahead.
