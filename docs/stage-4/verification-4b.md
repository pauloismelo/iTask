# Stage 4B verification

Date: 2026-12-26. Task H04, closed.

## Live check

On 2026-12-26 the product owner tested the live site and reported it as tested, without listing results step by step. No problem was reported.

## Automated

| What | Result |
| --- | --- |
| `pnpm check` | 688 tests pass |
| `pnpm test:e2e` | 34 journeys pass on desktop and on phone, on a local build |
| CI and deploy of `main` for H01 to H04 | Succeeded |

Screenshots from the journeys, desktop and phone, were looked at: the bell with its list and the Notifications page.

## What the spec asks, and where it is proved

| Spec | Evidence |
| --- | --- |
| Who is told of each event, never of their own, one for each action | `notifications.test.ts` |
| A User is not told of internal notes, and sees no ticket they cannot | `notifications.test.ts` |
| Nobody reads or marks another's, through the services or the database | `notifications.test.ts` |
| Opening a ticket marks its notifications read; mark all | `notifications.test.ts`, journey "each person is told" |
| The number updates without a reload, not while hidden, and keeps no one signed in | `unread-watch.test.ts`, the same journey |
| Ticket opened, assigned, answered with a mention, read | Journey "each person is told" |

## Found and fixed

- With a long list, **See all** and **Mark all as read** were at the end of the bell's scroll. Only the list scrolls now.

## To check on the live site

1. With two people signed in (two browsers), open a ticket as a User: the staff's bell counts it within seconds.
2. As Administrator, assign it: the assignee is told.
3. Answer with `@` and the User's name: the User is told, and the notification reads as a mention.
4. Open it from the bell: it becomes read. Try **See all** and **Mark all as read**.
5. Write an internal note: the User is not told.

## Known limits

- Nothing is sent by email, and SLA alerts are 4C.
- A list already open does not grow; opening the bell again shows what is new.
- Every Technical of the company and every Administrator hear of each new ticket.

## Not verified

- Signed in on the live site.
- A real phone and browsers other than Chromium.
- How it feels with thousands of notifications.
