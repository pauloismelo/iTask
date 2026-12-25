# Stage 2C: live updates

**Status: approved by the product owner on 2026-12-24.** Tasks are in `tasks-2c.md`.

The last of the three parts of stage 2 (see `spec.md`). When 2C is done, what one person changes appears on the screens of the others without reloading. Everything from 2A and 2B keeps working, and nobody sees anything they could not see before.

## What updates

| Screen | What follows other people's changes |
| --- | --- |
| Board table | Tickets and subitems: added, changed, moved, deleted and restored. Custom values and files in File columns. Groups, statuses and columns |
| Open ticket or subitem panel | Its fields, subitems, comments, mentions and files |

Other screens (company page, board settings, trash, administration) update when they are loaded again.

## How

- The browser asks the server whether anything changed on the board it shows. No outside service and no open connection.
- It asks every 10 seconds while the tab is visible, every 60 seconds after 5 minutes without any use of the page, and not at all while the tab is hidden. When the tab becomes visible again it asks at once.
- The answer says only whether something changed, never what. The browser then loads the screen again through the server, with the usual permission checks.
- The answer changes only with what the person can see. An internal note, or a change to another person's ticket, never changes the answer a User gets.
- The check is behind an ITask interface, so a push service can replace it later without changing the screens.
- If a check fails, the browser tries again more slowly, and says "Updates paused" after a minute without an answer.

### What a check is not

- It is not a view: it writes nothing to the activity log, and neither does the reload it causes.
- It is not use of the session: it never extends it. An open tab does not keep a person signed in.

## How a change appears

- The screen updates by itself. A new or changed ticket row or comment is highlighted for a few seconds. One's own changes are not highlighted.
- A short message, also read by screen readers, says that the screen was updated. Highlights do not move or flash for people who ask for reduced motion.
- Nothing the person is doing is lost: typed text, chosen files, an open form or menu, focus, scroll position, search, filters and expanded subitems.
- New and changed tickets follow the current search and filters. The one exception: a table row being typed in stays where it is, and in sight, until it is left.

## Editing the same thing

This covers fields that are typed: the title, the description and custom text, number, date and timeline values.

- If another person changes the field while it is being edited, what was typed stays, and a warning shows their value with two choices: **Keep mine** or **Use theirs**.
- The server checks this too: saving over a value that changed since editing began is refused and shows the same warning. So nothing is overwritten unseen, even between two checks.
- Choices made from a list (status, priority, assignee, group, person) apply as before: the last one wins, and the screen then shows it.

## When something goes away

| What happens while the screen is open | Result |
| --- | --- |
| The ticket or subitem is deleted | The panel closes and says it is no longer available |
| The board is deleted, or access to the company is removed | The page says it is no longer available |
| The person is deactivated or the session ends | The next check goes to sign-in |
| The company is archived | It becomes read-only for Administrators; others lose it as above |
| A comment being edited is deleted | The editing closes and says so |

These refusals come from a check the person did not ask for, so they are not recorded as `access.denied`.

## Data and audit

No new tables are expected. Checks are not audited, and there are no new audit actions. A refused save writes nothing.

## Tests

The four checks of stage 1 for any service that changes data. Also:

- A User's answer does not change with an internal note, its files, or another person's ticket, also with the database queried as `itask_app`.
- A person of another company gets the same answer as for a board that does not exist.
- A check and the reload after it write no activity or audit entry, and do not extend the session.
- Each kind of change in "What updates" changes the answer, for whoever can see it.
- A save over a value changed by someone else is refused.
- Journeys, on desktop and phone, with two people at once: a User sees a Technical's reply and status without reloading; a new ticket appears on a Technical's board; a comment being typed survives an update; two people edit a title and one is warned.

## Not in 2C

Notifications and emails, showing who is online or typing, updates of other screens, offline use, other views, SLA.
