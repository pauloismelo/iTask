# Stage 2C verification

Date: 2026-12-25. Task C06, closed.

## Live check

On 2026-12-25 the product owner tested the live site and reported it as tested, without listing results step by step. No problem was reported.

## Automated

| What | Result |
| --- | --- |
| `pnpm check` | 602 tests pass |
| `pnpm test:e2e` | 20 journeys pass on desktop and on phone, on a local build |
| CI and deploy of `main` for C01 to C05 | Succeeded |
| Live, signed out | `/sign-in` answers 200; the check answers 401 |

## What the spec asks, and where it is proved

| Spec | Evidence |
| --- | --- |
| A User's answer ignores internal notes, their files and other people's tickets, queried as `itask_app` | `changes.test.ts` |
| Another company gets the answer of a board that does not exist | `changes.test.ts` |
| A check and its reload write nothing and do not extend the session | `changes.test.ts`, `actor.test.ts`, journeys |
| Each kind of change moves the answer | `changes.test.ts` |
| Pace, hidden tab, "Updates paused" | `board-watch.test.ts` |
| Saving over another's change is refused | `conflicts.test.ts`, `held.test.ts` |
| Reply and status without reloading; new ticket on a Technical's board; typed comment survives; two people edit a title | Journeys |
| Deleted board, ticket or comment; ended session | Journeys; archived company and removed access in `changes.test.ts` |

## Found and fixed during verification

- A row being typed in was drawn again elsewhere when someone moved or filtered out its ticket, losing the text.
- A board read while someone removed a column could fail. The fault was older than 2C; automatic reloads made it likelier. Screens now read one snapshot (`snapshot.test.ts` failed before the fix).

## Cost of a check

Measured locally, 500 tickets and 1,000 comments, as a Technical: about 10 database statements (about 14 with a panel open), 21 ms from request to answer, 7 ms of server CPU. The stamp query alone takes 150 ms for staff with 5,000 tickets and 10,000 comments.

Estimate, not a measurement: 10 people with a tab open 8 hours on 22 days make about 630,000 checks a month, about 1.2 CPU hours at the local figure. Vercel Hobby includes 1,000,000 invocations and 4 CPU hours a month, and allows non-commercial use only ([Vercel: Hobby plan](https://vercel.com/docs/plans/hobby), read through a search summary).

## Known limits

- Your own change made in another tab or device is highlighted in the table.
- Another's change that arrives together with your own action is shown but not highlighted.
- A ticket deleted in the instant between a check and its reload shows "not found" and records `access.denied`.
- Typed text in a row that is not focused, such as one already showing a warning, is lost if its ticket moves.
- A tab left open across a deployment may show "Updates paused" until reloaded. Not tested.

## Not verified

- Signed in on the live site, anything beyond the product owner's check, including timing there.
- A real phone. The phone journeys use an emulated screen.
