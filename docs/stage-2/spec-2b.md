# Stage 2B: comments and files

**Status: approved by the product owner on 2026-12-24.**

The second of the three parts of stage 2 (see `spec.md`). When 2B is done, the people on a ticket can talk in it, Technicals and Administrators can keep internal notes, and files can be attached. Everything from 2A keeps working.

## Comments

- Tickets and subitems have comments, shown in their panel, oldest first, with author, date and files.
- Plain text up to 10,000 characters, keeping line breaks. Web addresses are clickable.
- A comment needs text, at least one file, or both.
- A User comments on their own tickets and their subitems. Technicals and Administrators comment on every ticket of their companies.
- **Internal note:** a Technical or Administrator can mark a comment as internal when writing it. Users never see it, nor its files, mentions or count. This cannot be changed after publishing.
- An internal note looks clearly different, and so does the form while writing one.

### Effect on the status

The rule applies to the ticket or subitem that receives the comment. A subitem's comment never changes its ticket.

| Status when a User comments | Result |
| --- | --- |
| Waiting on User, Resolved | Returns to the first In Progress status |
| New, In Progress | Unchanged |
| Closed | The comment is refused |

A User is also refused on a subitem of a Closed ticket. Comments of Technicals and Administrators never change the status, including on Closed tickets.

### Editing and deleting

- The author edits the text of their comment. It shows "edited", and the audit entry keeps the previous text. Files and the internal mark do not change.
- A User cannot edit once the ticket is Closed.
- Only Administrators delete and restore comments. A deleted comment takes its files with it and disappears from the panel. Restoring happens in the trash.

### Mentions

- Typing `@` offers people to mention. The mention shows their name, highlighted.
- A Technical or Administrator can mention anyone who can see the comment: in an internal note, Technicals and Administrators only.
- A User can mention only people already in the ticket: its assignee, and authors and people mentioned in comments the User sees. On a subitem, the people already in its ticket count too. So a User learns no new names.
- Nobody is notified until stage 4.

## Files

- Up to 25 MB each.
- Up to 10 per comment, 10 at ticket creation and 10 per File column value.
- Allowed: PNG, JPG, GIF, WEBP, HEIC, PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, ODT, ODS, ODP, TXT, CSV, ZIP. Everything else is refused.

### Where they are attached

| Place | Who adds | Who sees |
| --- | --- | --- |
| New ticket form | Whoever creates it | Whoever sees the ticket |
| Comment | Whoever can comment | Whoever sees the comment |
| File column (tickets only) | Technical, Administrator | Whoever sees the ticket |

The ticket panel also lists every file of the ticket the person can see, in one place. A subitem's panel lists its own.

In a comment or at creation, a file cannot be removed on its own: an Administrator can delete it, and restore it from the trash. In a File column, Technicals and Administrators remove files as they change any value, and an Administrator can restore them.

### Storage

- Cloudflare R2, in a private bucket, used only through the S3 API behind an ITask interface, so the provider can change.
- The browser sends and receives the bytes directly, through a link that works for 5 minutes and for one file. The server issues it after checking permission. This is the one exception to "every read and write goes through the server"; `docs/02-architecture.md` is updated.
- After an upload the server checks that the stored file has the announced size and that its content matches its type, and only then attaches it.
- Files are stored under random keys. Their names are only in the database.
- Every download goes through a permission check. There are no public addresses and no previews inside ITask.
- Signed links are never logged or audited.
- Uploads never attached are removed by the daily job after 24 hours.
- Deleted files are hidden, never erased.

Files are not scanned for viruses. The type list and the content check lower the risk, but do not remove it.

## Subitem panel

A subitem gets its own panel, at the same kind of address as a ticket, opened from the table and from its ticket's panel. It holds title, status, priority, assignee, comments and files. It still has no description or custom values.

## Data

New tables, each with `workspace_id` and row-level security in its own migration: comments, mentions and files. Row-level security hides internal notes, and their mentions and files, from Users, as well as everything on tickets that are not theirs.

A User's status change by commenting is enforced in the database: a User still cannot change anything else on a ticket.

Archived companies are read-only: comments and files can be read and downloaded, not added.

## Audit

New actions: `comment.created|updated|deleted|restored` and `file.uploaded|deleted|restored`, each in the same transaction as the change. A status change caused by a comment also writes `ticket.updated`.

A download writes `file.downloaded` to the activity log, like other views, kept for 12 months.

## Tests

The four checks of stage 1 for every service. Also:

- A User cannot read an internal note, its mentions or files, by page, address or server call, even with the database queried directly as `itask_app`.
- A User cannot get an upload or download link for another person's ticket.
- A file of the wrong size or content is never attached.
- Each row of the status table.
- Journeys, on desktop and phone: a User opens a ticket with a file; a Technical writes an internal note and a reply and sets Waiting on User; the User sees only the reply, answers, and the ticket returns to In Progress; an Administrator deletes and restores a comment.

## Not in 2B

Live updates, notifications and emails, rich text, previews and thumbnails, virus scanning, storage limits per company, versions of a file, comments on boards or groups.
