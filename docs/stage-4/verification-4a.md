# Stage 4A verification

Date: 2026-12-25. Task G05, closed.

## Live check

On 2026-12-26 the product owner tested the live site and reported it as tested, without listing results step by step. No problem was reported.

## Automated

| What | Result |
| --- | --- |
| `pnpm check` | 673 tests pass |
| `pnpm test:e2e` | 33 journeys pass on desktop and on phone, on a local build |
| CI and deploy of `main` for G01 to G05 | Succeeded |

Screenshots from the journeys, desktop and phone, were looked at: the company's SLA screen, a ticket's two clocks, the table's column and a Kanban card. The due dates shown for a ticket opened on a Friday night match the business hours.

## What the spec asks, and where it is proved

| Spec | Evidence |
| --- | --- |
| Working time skips nights, weekends and holidays, across years and daylight saving | `sla.test.ts` |
| On track, at risk at 80%, breached, paused, met; due dates move with pauses | `sla.test.ts` |
| Each event of the clocks, a change of priority and of targets; subitems, SLA off and earlier tickets have none | `sla-clocks.test.ts` |
| A User receives no SLA data: ticket, board and database rows | `sla-clocks.test.ts`, journeys |
| Only Administrators set it; audited; nothing changes if the audit fails | `sla-settings.test.ts` |
| Mark and filter by the worst state of the running clocks, or whether both were met | `sla-board.test.ts` |
| An Administrator turns SLA on and sets it | Journey "turns a company's SLA on and sets it" |
| A Technical sees the clocks, answers and resolves; the User sees none | Journey "sees a new ticket's clocks" |
| Column, card mark and filter; states change without a reload | Journey "the board marks each ticket's SLA", with the browser's clock moved forward |

## To check on the live site

1. Administration → Companies → **SLA** of a company: turn it on, set hours, targets and a holiday, save and reload.
2. Open a **new** ticket in that company. As Technical, see the two clocks and the SLA column.
3. Comment publicly, set Waiting on User, then Resolved, watching the states.
4. Sign in as a User: no SLA anywhere.

## Known limits

- Nobody is alerted: notifications and emails are 4B and 4C.
- Calendar and Timeline show no mark. The SLA filter applies there too.
- Tickets opened before the SLA was turned on show "—".

## Not verified

- Signed in on the live site.
- A real phone and browsers other than Chromium.
- How fast a board with many hundreds of old tickets computes their states.
