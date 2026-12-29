# Audit log

Every action by every person is recorded, in two tables with different guarantees.

| | `audit_event` | `activity_event` |
| --- | --- | --- |
| Records | Changes, sign-ins, denied access | Views and navigation |
| Written | Data changes: same transaction | After the response, in the background |
| If writing fails | The data change is rolled back | The entry is lost and the failure is logged |
| Kept | Forever | 12 months |

Nobody can edit or delete entries through ITask, including Administrators. The database owner still can, so access to the owner credentials must stay limited.

## Entry contents

Who, when, company, action, affected record, values before and after, IP, device and request ID.

- Store only the fields that changed, plus the record's name when it helps a reader.
- Never store passwords, hashes, tokens, reset links or full request bodies.
- An action touching several companies writes one entry per company. This includes invitations (created, resent, revoked and accepted) and a person's role change, deactivation and reactivation: one entry for each of their companies, or a single one without a company for Administrators.
- The delivery status of an invitation email (pending, sent, failed) is bookkeeping and is not audited.
- An upload that is not attached yet, and the check of its content, are bookkeeping too: nothing anyone else can see has changed. Attaching it is audited.
- Creating a notification and marking it read are bookkeeping: the action that caused it is already audited.
- The scheduled check marking an SLA clock as warned, with or without an alert, is bookkeeping too.
- Counting the questions a person asks the help assistant, keeping them without their name and marking an answer are bookkeeping: they change nothing anyone works with.
- A download writes `file.downloaded` to `activity_event`, when the link is handed out. Signed links are never stored or logged.

## Actions

| Action | Recorded when |
| --- | --- |
| `auth.signed_in`, `auth.signed_out` | Session created or ended by the person |
| `auth.sign_in_failed` | Wrong credentials or deactivated person. Stores the email typed, never the password |
| `auth.password_reset`, `auth.password_changed` | Password replaced |
| `invitation.created`, `invitation.resent`, `invitation.revoked` | Administrator action |
| `invitation.accepted` | Account created. Stores the privacy notice version shown |
| `workspace.created`, `workspace.updated`, `workspace.archived`, `workspace.restored` | Administrator action |
| `member.added`, `member.removed` | Company access changed |
| `user.role_changed`, `user.deactivated`, `user.reactivated` | Administrator action |
| `user.email_notifications_changed` | A person turns their notification emails on or off. One entry for each of their companies, or one without a company for Administrators |
| `access.denied` | A 403, or a 404 on a record requested by ID |
| `system.maintenance_ran` | Daily job finished. Stores how many views and unattached uploads it removed |
| `folder.created`, `folder.updated`, `folder.deleted` | Administrator action. Deleting lists the boards it released |
| `board.created`, `board.updated`, `board.deleted` | Administrator action. Creating lists the group and statuses that came with the board |
| `group.created`, `group.updated`, `group.deleted` | Administrator action. Deleting lists the tickets it moved |
| `status.created`, `status.updated`, `status.deleted` | Administrator action. Deleting lists the tickets that received another status |
| `column.created`, `column.updated`, `column.deleted` | Administrator action on a custom column. Removing keeps its values |
| `board.restored`, `group.restored` | Administrator action, from the trash |
| `ticket.created` | A person opens a ticket. Stores what they wrote |
| `ticket.updated` | A Technical or Administrator edits the title, description, priority, status or a custom column |
| `ticket.moved` | A Technical or Administrator moves it to another group |
| `ticket.taken` | A Technical or Administrator takes an unassigned ticket |
| `ticket.assigned` | An Administrator assigns, reassigns or unassigns it |
| `ticket.deleted`, `ticket.restored` | An Administrator deletes a ticket or subitem, or restores it |
| `comment.created` | A comment or internal note on a ticket or subitem. Stores the text and who it mentions. A status it changes is a `ticket.updated` |
| `comment.updated` | The author edits the text. Stores the previous and new text, and the mentions |
| `comment.deleted`, `comment.restored` | An Administrator deletes a comment, or restores it from the trash |
| `file.uploaded` | A checked upload is attached to a ticket, comment or File column. Stores the name and size |
| `file.deleted`, `file.restored` | A Technical or Administrator removes a file from a File column, or an Administrator deletes any file or restores it from the trash. Stores the name and size |
| `sla.updated` | An Administrator changes a company's SLA: on or off, business hours or targets. Stores what differs |
| `sla.holiday_added`, `sla.holiday_removed` | A date of the company's holidays |

Add new actions to this table and to the `AuditAction` type in the same commit.

## Denied access

The refused transaction rolls back, so record `access.denied` in a **new** `withActor()` transaction afterwards. Row-level security makes a missing record and a forbidden one look the same, so for a 404 store the requested ID with `reason: "not_found_or_forbidden"`.

## Views and navigation

- A small client component sends the current path to `POST /api/activity` when the path changes. Do not record paths from page rendering: Next.js prefetches links, which would log pages nobody opened.
- The server takes the person from the session, checks the workspace ID is one they can access, and strips query strings and tokens from the path.
- Write with `after()` so the response does not wait.
- Stage 1 actions: `page.viewed`, `workspace.viewed`.
- Someone who blocks the script can avoid being recorded here. From stage 2, opening a ticket or downloading a file is recorded by the server when it returns the data.
- Stage 2 actions: `board.viewed`, `ticket.viewed`, written by the server from the page that returns the data. These pages have no `loading.js`, so fetching a link ahead does not render them; a journey checks it. Redrawing the page after a change is not an opening. A ticket opened by its address returns its board too, so both are recorded.

## Privacy

Entries contain IP addresses and browsing activity. The invitation page links to a privacy notice, and acceptance stores its version. **The notice text must be written or approved by the business before launch.**
