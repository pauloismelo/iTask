# Stage 4B: notifications inside the system

**Status: approved by the product owner on 2026-12-26.** Tasks are in `tasks-4b.md`.

The second of the three parts of stage 4 (see `spec-4a.md`). When 4B is done, each person sees inside ITask what happened that concerns them. Nothing is sent by email, and SLA alerts come in 4C. Everything from 4A keeps working.

## Who is notified of what

| Event | Who is notified |
| --- | --- |
| A new ticket is opened | The company's Technicals and the Administrators |
| A ticket or subitem is assigned to someone | The new assignee |
| Someone is mentioned in a comment | The person mentioned |
| A new comment on a ticket or subitem | Its requester and its assignee |
| The status of a ticket or subitem changes | Its requester and its assignee |

- Nobody is notified of what they did themselves. Taking a ticket notifies nobody.
- One action gives a person at most one notification, the most specific one:
  - A mention, not also a new comment.
  - An assignment, not also a new ticket.
  - A User's comment that reopens a ticket is a new comment, not also a status change.
- Editing a comment notifies only the people it newly mentions.
- A new subitem is not a new ticket. On a subitem, the requester of its ticket is notified like its own, who is whoever added it.
- A User is never notified of an internal note.

## What a notification says

Who did it, what happened, the ticket's number and current title, the company, and when. A status change says the status it moved to. It never carries the text of a comment.

A person sees a notification only while they can see its ticket. One about a deleted ticket, or a company they were removed from, is hidden, and returns if the access does.

## Where they appear

- A **bell** on every screen, with the number of unread notifications (99+ above 99). It opens the 20 most recent.
- A **Notifications** page with all of them, newest first, 50 at a time.
- Choosing a notification opens its ticket or subitem.
- The number updates without a reload, on the same rhythm as the board in 2C: every 10 seconds, slower when the page is not used, not while the tab is hidden. Like that check, it is not a view and does not extend the session.
- Unread is told in words as well as by look.

## Read and unread

- Opening a ticket or subitem, from a notification or from anywhere else, marks its notifications as read.
- **Mark all as read** does so for every notification.

## Records

Notifications are kept. Creating one and marking it read are bookkeeping, like the delivery status of an invitation email: the action that caused it is already audited, and reading is already recorded as a view. They write no entry in the audit log.

## Permissions

Each person reads and marks only their own. Nobody, Administrators included, reads another person's. The database enforces it.

## Tests

The four checks of stage 1 for marking as read. Also:

- Each event of the table above, who receives it and who does not, and the one-per-action rules.
- A User is not notified of internal notes, and no notification shows a ticket its reader cannot see.
- A person cannot read or mark another's notifications, by any route.
- Journeys, on desktop and phone: a User opens a ticket and the Technical is notified; an Administrator assigns it and the assignee is notified; the Technical answers with a mention, the person opens the notification and it becomes read; mark all as read.

## Not in 4B

Emails and SLA alerts (4C); choosing which notifications to receive; push notifications of the browser or phone; sound; grouping several into one; deleting notifications; automatic removal of old ones.
