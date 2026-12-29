---
title: SLA on tickets
summary: First response and resolution targets, their states and alerts.
category: sla
order: 1
roles: TECHNICAL, ADMIN
keywords: service level, sla, breach, at risk, paused, met, on track, due, clock, first response, resolution, alert
---

On companies that use SLA, each ticket has two clocks, both starting when it is created.

| Event | First response | Resolution |
| --- | --- | --- |
| First public comment by the staff | Stops | Goes on |
| Internal note | Goes on | Goes on |
| Status Waiting on User | Pauses | Pauses |
| Resolved or Closed | Stops | Stops |
| Reopened | Stays stopped | Goes on, keeping the time used |

So a clock stops counting for good when its target is met, and for a while when the ticket is **Waiting on User**.

Changing the priority applies the new targets counting from the creation of the ticket.

## States

| State | Meaning |
| --- | --- |
| On track | Less than 80% of the target used |
| At risk | 80% or more used |
| Breached | The target has passed |
| Paused | Waiting on User |
| Met | Done within the target |

The panel shows both clocks and when each is due, in the company's time zone. The table, the Kanban cards and the **SLA** filter show the worst state.

## Alerts

The assignee is alerted when a target is at risk. When it is breached, the Administrators are alerted too. Without an assignee, Technicals and Administrators are alerted. Alerts are not turned on for this site yet, so watch the states on screen.

Users see nothing about SLA. Subitems have none, and neither do tickets created while SLA was off.
