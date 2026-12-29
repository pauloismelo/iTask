# Stage 4C: emails and SLA alerts

**Status: approved by the product owner on 2026-12-26.** Tasks are in `tasks-4c.md`.

The last of the three parts of stage 4 (see `spec-4a.md`). When 4C is done, the notifications of 4B also arrive by email, and the staff is warned before a target is missed. Everything from 4A and 4B keeps working.

## The scheduled check

A scheduled GitHub Actions job asks ITask every 5 minutes to send what is due: SLA alerts and notification emails. Only that job can ask, with a secret. GitHub may run it late, so nothing here is exact to the minute.

## SLA alerts

Each clock, first response and resolution, warns at most twice: once when it is **At risk** (80% of the target used) and once when it is **Breached**.

| Ticket | At risk | Breached |
| --- | --- | --- |
| With an assignee | The assignee | The assignee and the Administrators |
| Without one | The company's Technicals and the Administrators | The company's Technicals and the Administrators |

- A clock that is paused or stopped does not warn. One answered or resolved late, before the check saw it, does not warn either.
- A clock already breached when first seen sends the breach alert only.
- A clock that goes back to On track, for example after a change of priority or reopening, does not warn again for the same state.
- No alerts while the company's SLA is off. Users never receive one.
- When the schedule is turned on, what is already at risk or breached is not warned of, on a paused ticket either. What becomes due afterwards is.

An alert appears in the bell like any notification and is emailed by the same check, without waiting.

## Notification emails

Every notification of 4B can be emailed: a new ticket, an assignment, a mention, a comment and a status change.

- An email is sent only if the notification is still **unread 10 minutes** after it was created.
- What is waiting for one person about one ticket goes in **one email**.
- A notification is emailed at most once. Reading it later, or not, sends nothing more.
- The email says who did what, the ticket's number, title and company, and links to it. It never carries the text of a comment.
- It is sent only to someone who is active and can still see the ticket.
- Notifications that already exist when the schedule is turned on are not emailed.

## Turning emails off

The **Account** screen has a switch, on at first: **Email me notifications**. Off stops the emails of notifications. SLA alerts are still emailed to the staff. The change is recorded in the audit log.

## Failures

An email that fails is tried again at the next checks, three times in all. The failure is logged without the address or the content. Sending is bookkeeping and writes no audit entry.

## Permissions

Each person changes only their own switch. The database enforces it.

## Tests

The four checks of stage 1 for the switch. Also:

- Each row of the alert table, each state once, and no alert when paused, stopped or off.
- An email waits 10 minutes, is not sent if read, groups by ticket, is sent once and follows the switch.
- Nothing is sent to a person who cannot see the ticket, and a User receives no SLA alert.
- The check refuses anyone without the secret, and two checks at once send nothing twice.
- Journey, on desktop and phone: a person turns emails off and on. Emails and alerts are checked against the local mail server.

## Not in 4C

Choosing emails by type; digests; replying by email; browser or phone push; alerts to people outside the table; reports (stage 5).
