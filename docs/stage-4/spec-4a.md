# Stage 4A: SLA targets and clock

**Status: approved by the product owner on 2026-12-25.** Tasks are in `tasks-4a.md`.

## Stage 4

Stage 4 adds SLA and notifications. It is delivered in three parts, each deployed and used before the next is specified.

| Part | Delivers |
| --- | --- |
| **4A** | Targets, business hours, holidays and the SLA clock, shown to the staff |
| 4B | Notifications inside the system |
| 4C | Emails and SLA alerts, checked every few minutes by a scheduled GitHub Actions job |

This document specifies 4A only. When 4A is done, each company can set its SLA, and Technicals and Administrators see how every ticket stands against it. Nobody is alerted yet.

## Settings of a company

Only Administrators change them.

- SLA is **off** until an Administrator turns it on for the company.
- **Business hours**: the working days of the week and one start and end time, the same for each working day. Starts as Monday to Friday, 9:00 to 18:00, in the company's time zone.
- **Holidays**: a list of dates with a name. Nothing counts on them for a priority that follows business hours.
- **Targets**, for each priority: first response, resolution, and whether the clock follows **business hours** or runs **24/7**. A target is a number of hours or days.

| Priority | First response | Resolution | Clock to start with |
| --- | --- | --- | --- |
| Critical | 1 hour | 8 hours | Business hours |
| High | 4 hours | 24 hours | Business hours |
| Medium | 8 hours | 3 days | Business hours |
| Low | 24 hours | 5 days | Business hours |

A **day** is one working day in business hours (9 hours with the starting times), and 24 hours in 24/7. So 3 days of a Medium ticket created on Monday at 10:00 end on Thursday at 10:00. **24 hours** in business hours means 24 working hours, which is almost three working days.

## Which tickets have SLA

- Tickets created while the company's SLA is on. Those that existed before it was turned on have none.
- Subitems have none.
- Turning SLA off hides it everywhere. Turning it on again does not give SLA to tickets created while it was off.

## The two clocks

Each ticket with SLA has a **first response** clock and a **resolution** clock. Both start when the ticket is created.

| Event | First response | Resolution |
| --- | --- | --- |
| First public comment by a Technical or Administrator | Stops | Goes on |
| Internal note | Goes on | Goes on |
| Status that means Waiting on User | Pauses | Pauses |
| Leaving that status | Goes on | Goes on |
| Status that means Resolved or Closed | Stops, if still running | Stops |
| Reopened | Stays stopped | Goes on, keeping the time already used |

- A change of priority applies the new targets from the creation of the ticket: the time already used counts.
- A change of targets, business hours or holidays applies to the clocks still running. A stopped clock keeps its result.

## What the staff sees

Each clock is in one state:

| State | Meaning |
| --- | --- |
| **On track** | Running, with less than 80% of the target used |
| **At risk** | Running, with 80% or more used |
| **Breached** | The target passed, whether still running or stopped late |
| **Paused** | Waiting on User |
| **Met** | Stopped within the target |

- The **ticket panel** shows both clocks, each with its state and when it is due, in the company's time zone. A stopped clock says when it stopped.
- The **table** has an **SLA** column and each **Kanban card** a mark, with the worst state of the two clocks still running; a finished ticket shows whether both were met.
- The search and filters gain an **SLA** filter: At risk and Breached. It goes by the mark a ticket shows, so Breached also finds finished tickets that missed a target.
- A state is always written, never told by color alone.
- States change on screen as time passes, without a reload.

Users see nothing of this, and it is not sent to their browser.

## Data, audit and access

New tables for the company's settings, targets and holidays, and for each ticket's clocks, all under row-level security. Changing settings, targets or holidays writes to the audit log. Stopping or pausing a clock follows from an action that is already recorded, and writes nothing more.

## Tests

The four checks of stage 1 for each service that changes data. Also:

- The clock counts only working time: nights, weekends and holidays are skipped, across months and years, and across a change to or from daylight saving time.
- Each event of the table above, and a change of priority.
- A User receives no SLA data by any route.
- Journeys, on desktop and phone: an Administrator turns SLA on and sets it; a Technical sees a new ticket's clocks, answers and resolves it; the User sees none of it.

## Not in 4A

Alerts, notifications and emails; the scheduled check; reports and charts (stage 5); targets for a board or a person; a lunch break or different hours on different days; pausing in other statuses; SLA in the Calendar and Timeline.
