# Stage 3C verification

Date: 2026-12-25. Task F04, closed.

## Live check

On 2026-12-25 the product owner tested the live site and reported it as tested, without listing results step by step. No problem was reported.

## Automated

| What | Result |
| --- | --- |
| `pnpm check` | 641 tests pass |
| `pnpm test:e2e` | 30 journeys pass on desktop and on phone, on a local build |
| CI and deploy of `main` for F01 to F04 | Succeeded |

Screenshots of the Timeline from the journeys, desktop and phone, were looked at: both scales and the date fields. The page is no wider than the screen.

## What the spec asks, and where it is proved

| Spec | Evidence |
| --- | --- |
| Periods of each scale; bars across months and years, cut at the edges; a day never shifts with a time zone | `timeline.test.ts` |
| Moving keeps the length; stretching changes one date and never crosses the other | `calendar.test.ts`, `timeline.test.ts`, journey "changes dates on the Timeline" |
| A User sees only their own tickets and is offered no change | Journey "which a User only reads" |
| View, column, scale and period kept by a reload; switching writes no activity; the panel returns to the period | Same journey |
| Today marked; tickets outside the period counted; No date; names stay while the days scroll | Same journey |
| Dates changed by field, by moving, by each end and from **No date**; the User sees the new bar | Journey "changes dates on the Timeline" |
| A change over someone else's is refused and says why; no dragging on a phone or in months | Same journey |
| Others' changes appear, move and disappear, highlighted; a drag and a date being typed are not interrupted | Journey "the Timeline follows others" |
| Permission is checked by the server for every change | Existing tests of `setValue` |

## Found and fixed during the stage

- A second change of a date, made before the first was saved, was refused as someone else's. This was also on the live Calendar since E02. Nothing wrong was saved.
- Today was not marked in a period with no bar, nor in the heading of the months.
- A bar of one day in months was too thin to see.

## Known limits

- The drag held open during an update is tested by sending the browser's drag events one by one.
- The ends of a bar are dragged with the pointer only. By keyboard, the date fields set them.
- A closed group opens again after a reload, as the spec says.

## Not verified

- Signed in on the live site.
- A real phone, a touch screen with a mouse, and browsers other than Chromium.
- The Timeline in an archived company: it uses the same rule as the table to offer no changes, but no journey opens it.
- A board with many hundreds of tickets: all are drawn at once.
- A board with no Date or Timeline column, on screen: no journey opens one.
