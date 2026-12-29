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

## Stage 2A tables

| Table | Holds |
| --- | --- |
| `folder`, `board` | Folders and boards of a company |
| `board_group`, `board_status`, `board_column` | A board's groups, statuses and custom columns |
| `ticket` | Tickets and subitems (`parent_id`) |
| `ticket_value` | Custom column values |
| `ticket_counter` | Last ticket number of each company. Only the database touches it |

## Stage 2B tables

| Table | Holds |
| --- | --- |
| `comment` | Comments and internal notes on tickets and subitems |
| `comment_mention` | Who each comment mentions |
| `file` | Name, size and storage key of each file; the bytes are in storage |

The database also enforces that:

- Users never read internal notes or their mentions, and read comments only on their own tickets.
- Only the author changes a comment's text, and only Administrators delete and restore. Comments are never erased.
- A User's comment on a Waiting on User or Resolved ticket returns it to In Progress, and on a Closed one is refused. `previous_status_id` keeps the status it left, for the audit entry.
- A mentioned person can see the comment. A User mentions only people already in the ticket.
- Whoever wrote or is mentioned in a comment you can see can be named.
- A file is seen with its ticket, comment and column. Until attached, only whoever is uploading it sees its record.
- Only the uploader attaches a file, to their own comment or to a ticket of the board it was sent for. What it is, and where it was attached, never change. Records of attached files are never erased.
- An upload nobody attached is removed by the daily job after 24 hours, bytes first, through `app.expired_uploads` and `app.purge_uploads`. After 23 hours it can no longer be attached.
- Only Technicals and Administrators attach to a File column, which must be a live one, on a ticket and not a subitem. They remove its files through `app.remove_column_file`: they may not read a deleted file, so a plain update is refused. Removing the column hides its files.

## Stage 4A tables

| Table | Holds |
| --- | --- |
| `sla_settings` | Whether a company has SLA, its working days and hours |
| `sla_target` | First response and resolution of each priority, and whether it runs 24/7 |
| `sla_holiday` | The company's holidays |
| `ticket_sla` | When a ticket's first response and resolution happened, and the rules that counted then |
| `sla_pause` | The stretches in which its clocks did not count |

Triggers keep the last two: a new ticket, a change of status or of what a status means, and a public comment by the staff. The app only reads them.

The staff of a company reads them; only Administrators write, and not in an archived company. Users read nothing of SLA.

## Stage 2A rules

Composite foreign keys keep folder, board, group, status, ticket and value inside one company and one board. A subitem is always in its ticket's group and moves with it.

The database enforces these even if a service forgets:

- Users read only their own tickets, their subitems and values, and the groups that hold them.
- An archived company is read-only.
- Only Administrators delete, restore or reassign a ticket. A Technical can only take an unassigned one.
- A ticket's company, board, parent, requester and number never change.
- An assignee is a Technical or Administrator with access to the company.
- Tickets are never erased: the app role cannot delete them.
- A ticket is never created in, or moved to, a deleted group, even at the same moment.
- Whoever requested or holds a ticket you can see, or is in one of its Person columns, can be named, though you share no company with them.
- Technicals can name every Administrator.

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

- **A read policy that passes a column to a function runs it for every row.** Ask about the person in a sub-select instead, such as `workspace_id = ANY ((SELECT app.member_workspaces())::text[])`. A test fails otherwise.
- **Listing every person without a filter is still slow for a User** (seconds with 16,000 people), because of the policy that names who is on their tickets. Always ask for people by ID or through their company.
- **Supabase can expose the `public` schema through its Data API.** Every table has row-level security with no policy for Supabase's roles, and the Data API is switched off in setup.
- **Company and board names are unique ignoring case** through indexes on `lower(name)`. Prisma cannot describe them, so they exist only in their migrations.
- **Prisma cannot describe partitions.** `security.sql` rebuilds the two log tables as partitioned, keeping the names Prisma expects. Partitions live in the `partitions` schema.
- **Watch new migrations for unwanted changes.** If Prisma proposes altering or dropping a log table, stop: the schema and SQL have diverged.
- **`updateMany` returns a count of 0 when row-level security hides the row.** Services must check the count, or use `update`, which throws.
- **A missing monthly partition does not block writes.** Rows go to the default partition. The daily job creates partitions three months ahead.

## Stage 4B tables

| Table | Holds |
| --- | --- |
| `notification` | What happened that concerns one person: the kind, the ticket, who did it (with the name as it was), and when it was read |

Triggers create them: a new ticket, an assignment, a status change, a comment and a mention. One transaction gives a person one for each ticket, the most specific. Each person reads their own, of tickets they can see, and writes only when they read it.

## Stage 4C tables

| Table | Holds |
| --- | --- |
| `notification_settings` | Whether a person is emailed their notifications. No row means yes. Each person reads and changes only their own |

`notification` also keeps the state of its email: when it was sent or given up, when a check took it, and how many times it was tried. Only two functions write it, for the scheduled check, which acts for no person.

For SLA alerts, `ticket_sla` keeps when the staff was warned of each clock, and an alert is a `notification` with no one who did it and the clock it is about. Functions for the scheduled check read the running clocks and write both. `ticket_sla.alerts_since` is set on the tickets that existed when the schedule was turned on: what was due at that moment counts as warned.

## Help assistant tables

| Table | Holds |
| --- | --- |
| `assistant_usage` | How many questions each person asked the help assistant on each day (UTC). The app has no access to it: `app.take_assistant_question` counts, and refuses past the limits |
| `assistant_question` | The questions asked: day, role, question, answer, articles, model, whether answered and the mark. Nothing about who asked. Only Administrators read it; `app.record_assistant_question` adds, and drops what is older than 90 days; `app.mark_assistant_question` marks |
