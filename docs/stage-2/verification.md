# Stage 2A verification

Evidence for each behavior in `spec.md`. Test files are in `tests/`. CI runs all of them on each push to `main`, before the deployment.

"Journeys" means `e2e/journeys.spec.ts`, run on a desktop and a phone size against a production build.

## What the spec asks of the tests

| Spec | Status | Evidence |
| --- | --- | --- |
| Every service: works for the allowed role, fails for each other role, writes the right entry, changes nothing if the entry fails | Verified | `integration/boards`, `board-settings`, `columns`, `tickets`, `subitems`, `trash` tests. Each has a case that turns the audit log off and compares the data before and after |
| A User cannot read another person's ticket in the same company, by address or by calling the server | Verified | `tickets.test.ts`: "answers 404 for another User's ticket and records it". Journeys: "another User does not see the first one's ticket" |
| Two simultaneous "take" attempts give one winner | Verified | `tickets.test.ts`: "gives one winner when two take at the same moment", ten rounds. It fails without the row lock |
| Journeys: an Administrator sets up a board; a User opens a ticket; a Technical takes and resolves it; the User sees the new status; another User does not see it | Verified | Journeys, desktop and phone |

## Behavior

| Area | Status | Evidence |
| --- | --- | --- |
| Company isolation, and Users seeing only their own tickets, subitems and values, enforced by the database | Verified | `boards-isolation.test.ts` talks to the database directly, without the services. `policy-cost.test.ts` keeps the read checks to once per query |
| Folders, boards and groups: names, order, intake group, default statuses, deleting | Verified | `boards.test.ts`, `board-settings.test.ts` |
| Statuses: meanings, at least one of each, replacing one in use | Verified | `board-settings.test.ts`, "statuses" |
| Tickets: fields, numbering per company, who creates, sees, edits, moves, takes and assigns | Verified | `tickets.test.ts`, journeys |
| Search and filters: title or number, several values, "Me" and "Unassigned", kept in the address, hidden groups, empty result | Verified | `unit/ticket-filter.test.ts`, journeys: "search and filters narrow the board" |
| Subitems: one level, same taking and assigning rules, hidden with their ticket | Verified | `subitems.test.ts`, journeys |
| Custom columns: the five types, who reads and writes, removal keeps values | Verified | `columns.test.ts`, journeys |
| Delete and restore: ticket, subitem, group, board | Verified | `trash.test.ts`, journeys |
| Archived companies are read-only | Verified | A case in each service's tests |
| Every audit action in `docs/05-audit-log.md` has a test that finds its entry | Verified | All appear in `integration` tests. `unit/audit-actions.test.ts` keeps the catalog and the code equal |
| `board.viewed` and `ticket.viewed` are recorded when a board or ticket is opened, and only then | Verified | `activity.test.ts`; journeys: "opening a board or a ticket is recorded, and nothing else is" |
| Keyboard | Partly | Journeys use the keyboard for groups, renaming, filter menus, adding subitems and focus after saving. Not every control was walked through, and no screen reader was tried |
| Loading, empty and error states | Partly | Buttons and fields say when they are saving, links spin while loading, and lists have empty messages. The error page exists, but no test forces it |

## Measured

On a local database, in rolled-back transactions:

| Query | Time |
| --- | --- |
| Listing a board of 5,000 tickets (A04b) | 3 ms |
| Its custom values, three columns (A08) | 8 ms |
| 5,000 subitems, for a Technical and for a User (A09) | 15 ms, 28 ms |
| The choices of a Person column, with 16,000 people (A08) | 52 ms |

These are database times. The time to draw a board of thousands of tickets in the browser was not measured.

## Limits of this verification

- Nothing was tried on the live site with an account: after each deployment only the sign-in page was checked to answer.
- Journeys run locally and in CI, not against production.
- A board has no paging. Every ticket a person can see is sent to the browser.
- Search ignores case, not accents.
- Others' changes appear after a reload. Live updates are part 2C.

## Still open before launch

As listed in `../stage-1/verification.md`: privacy notice text, production domain and sending address, backups with a tested restore, and verifying the database server's certificate.
