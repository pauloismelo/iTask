# Stage 3A verification

Date: 2026-12-25. Task D04, closed.

## Live check

On 2026-12-25 the product owner tested the live site and reported it as tested, without listing results step by step. No problem was reported.

## Automated

| What | Result |
| --- | --- |
| `pnpm check` | 605 tests pass |
| `pnpm test:e2e` | 23 journeys pass on desktop and on phone, on a local build |
| CI and deploy of `main` for D01 to D03 | Succeeded |

Screenshots of the Kanban from the journeys, desktop and phone, were looked at: no overlap, and the page is no wider than the screen.

## What the spec asks, and where it is proved

| Spec | Evidence |
| --- | --- |
| A User's Kanban holds only their own tickets and offers no change | Journey "which a User only reads" |
| Choice kept in the address; search and filters carry between views | `kanban.test.ts`, same journey |
| Switching views writes no activity; the panel returns to the view | Same journey |
| Status by list, by dragging; take and assign; refused change goes back | Journey "changes tickets from their cards" |
| No dragging on a phone | Same journey |
| Cards follow others and are highlighted; a drag is not interrupted | Journey "holds still while a card is dragged" |
| Permission is checked by the server for every change | Existing tests of `updateTicket`, take and assign |

## Found and fixed during the stage

- On a phone and on desktop, text for screen readers inside the columns widened the whole page, and on a phone the ticket panel could not be closed.
- A column was read out as its name twice.

## Known limits

- The drag held open during an update is tested by sending the browser's drag events one by one. A whole drag with the pointer is tested apart.
- Lists open on a card close if someone else moves that card.

## Not verified

- Signed in on the live site, anything beyond the product owner's check.
- A real phone, a touch screen with a mouse, and browsers other than Chromium.
- The Kanban in an archived company: it uses the same rule as the table to offer no changes, but no journey opens it.
- A board with many hundreds of cards: all are drawn at once.
