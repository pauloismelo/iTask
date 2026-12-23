# Product scope

ITask is a ticket and task system for a group of companies, modeled on monday boards. Each company is a workspace with its own people, and the same Administrators run all of them.

- English interface and emails, invite-only, no fixed limit on companies or people.
- monday's board behavior and general layout, with ITask's own name, icons, colors and text.
- Out of the MVP: automations, WhatsApp, Slack, Google and Microsoft sign-in, other languages.

## Stages

| Stage | Delivers |
| --- | --- |
| **1. Access and audit foundation** | Sign-in, invitations, companies, roles, permissions, audit log |
| 2. Table board and tickets | Folders, boards, groups, columns, tickets, subitems, comments, files, live updates |
| 3. More views | Kanban, Calendar, Timeline |
| 4. SLA and notifications | Targets, business hours, alerts, in-app and email notifications |
| 5. Dashboard and audit panel | Charts, audit filters and export |

Each stage is deployed and tested before the next begins. The rest of this document is context for later stages, so stage 1 choices do not block them.

## Later: boards and tickets

- Structure: Workspace, Folder (optional), Board, Group, Ticket, Subitem (one level).
- Column types: Status, Person, Date, Priority, Text, Number, File, Timeline.
- Users create tickets inside the board. They see only their own tickets and the groups that hold them, and afterwards can only comment.
- Technicals see and update every ticket in their companies and can take unassigned ones. If two take the same ticket, the first one wins.
- Only Administrators assign tickets or change an existing assignee.
- The User suggests a priority at creation, and a Technical can correct it.
- Default statuses: New, In Progress, Waiting on User, Resolved, Closed. Administrators edit them per board, and each custom status maps to one of these five meanings.
- A User's comment on a Resolved ticket returns it to In Progress. Other status changes are manual.
- Deleted content is hidden and restorable by an Administrator.

## Later: SLA

Each company sets its own time zone, business hours and targets. The clock can follow business hours or run 24/7, and it pauses in Waiting on User.

| Priority | First response | Resolution |
| --- | --- | --- |
| Critical | 1 hour | 8 hours |
| High | 4 hours | 24 hours |
| Medium | 8 hours | 3 days |
| Low | 24 hours | 5 days |

The assignee is alerted when 80% of a target is used. When a target is missed, Administrators are alerted too.
