# Stage 3B verification

Date: 2026-12-25. Task E04, closed.

## Live check

On 2026-12-25 the product owner tested the live site and reported it as tested, without listing results step by step. No problem was reported.

## Automated

| What | Result |
| --- | --- |
| `pnpm check` | 624 tests pass |
| `pnpm test:e2e` | 27 journeys pass on desktop and on phone, on a local build |
| CI and deploy of `main` for E01 to E04 | Succeeded |

Screenshots of the Calendar from the journeys, desktop and phone, were looked at: the month, a busy day, No date and the date fields. The page is no wider than the screen.

## What the spec asks, and where it is proved

| Spec | Evidence |
| --- | --- |
| Weeks from Monday; a day never shifts with a time zone; today is the company's | `calendar.test.ts` |
| A Timeline covers each day across months and years; moving keeps its length | `calendar.test.ts`, journey "changes dates on the Calendar" |
| A User sees only their own tickets and is offered no change | Journey "which a User only reads" |
| View, month and column kept by a reload; switching writes no activity; the panel returns to the month | Same journey |
| Three tickets on a day, the rest behind **N more** | Journey "a busy day" |
| Date changed by field and by dragging, removed, given from **No date**; the User sees the new day | Journey "changes dates on the Calendar" |
| A change over someone else's is refused and says why; no dragging on a phone | Same journey |
| Others' changes appear, move and disappear, highlighted; a drag and a date being typed are not interrupted | Journey "the Calendar follows others" |
| Permission is checked by the server for every change | Existing tests of `setValue` |

## Found and fixed during the stage

- The date fields took the keyboard back each time the screen was drawn. An update from someone else saved a date that was still being typed. This was live between E02 and E03.
- In a narrow day, the hidden loading mark of a ticket's link took a line of its own.

## Known limits

- The drag held open during an update is tested by sending the browser's drag events one by one.
- A ticket that someone else moves to another day takes the keyboard's focus with it from its old place: the focus is not carried to the new one.
- A date can be removed only through the date fields, not by dragging to **No date**.

## Not verified

- Signed in on the live site.
- A real phone, a touch screen with a mouse, and browsers other than Chromium.
- The Calendar in an archived company: it uses the same rule as the table to offer no changes, but no journey opens it.
- A board with many hundreds of tickets: all are drawn at once.
- A board with no Date or Timeline column, on screen: no journey opens one.
