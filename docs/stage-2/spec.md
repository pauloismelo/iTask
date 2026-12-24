# Stage 2: table board and tickets

**Status: approved by the product owner on 2026-12-23.**

Stage 2 is delivered in three parts. Each is deployed and used before the next is specified.

| Part | Delivers |
| --- | --- |
| **2A** | Folders, boards, groups, statuses, columns, tickets, subitems |
| 2B | Comments with internal notes, files |
| 2C | Live updates |

This document specifies 2A only.

When 2A is done, an Administrator can set up boards in each company, a User can open a ticket and follow it, and Technicals can take and work tickets.

There is no monday reference board. The layout follows monday's general table view, with ITask's own colors, icons and text.

## Structure

Company → Folder (optional) → Board → Group → Ticket → Subitem (one level).

Every new table carries `workspace_id` and gets row-level security in the same migration.

## Screens

| Path | Who | Purpose |
| --- | --- | --- |
| `/w/[workspaceId]` | Members, Administrators | Folders and boards of the company |
| `/w/[workspaceId]/b/[boardId]` | Members, Administrators | Table of tickets by group |
| `/w/[workspaceId]/b/[boardId]/t/[ticketId]` | Who can see the ticket | Ticket panel over the board |
| `/w/[workspaceId]/b/[boardId]/settings` | Administrator | Groups, statuses and columns |
| `/w/[workspaceId]/trash` | Administrator | Restore deleted boards, groups and tickets |

The table has collapsible groups with a color bar, and cells edited in place. On a phone, each ticket is a card. Everything works by keyboard and has loading, empty and error states.

## Behavior

### Boards, folders and groups

- Only Administrators create, rename, order, move and delete them.
- A board name is unique in its company, ignoring case.
- A new board has one group, the five default statuses and no custom columns.
- The first group is the intake group: tickets created by Users go there. A board always has at least one group.
- Deleting a folder keeps its boards, outside any folder. Deleting a group requires moving its tickets to another group first.

### Statuses

- Each board has its own statuses: name, color, order and one of five meanings: New, In Progress, Waiting on User, Resolved, Closed.
- Defaults are those five names.
- Every meaning keeps at least one status. The first status of a meaning is the one the system uses.
- A status in use can be removed only by choosing another for its tickets.

### Tickets

| Field | Notes |
| --- | --- |
| Number | Sequential per company, shown as `#123` |
| Title | Required, up to 200 characters |
| Description | Plain text, up to 10,000 characters |
| Status | Starts at the board's first New status |
| Priority | Critical, High, Medium (default), Low |
| Requester | Who created it |
| Assignee | Empty at creation. A Technical or Administrator with access to the company |
| Created, updated | Set by the system |

- A User creates a ticket with title, description and suggested priority.
- A User sees only the tickets they requested, and only the groups that hold them. After creating a ticket they cannot change it.
- Technicals and Administrators see and edit every ticket in the company, and can move it between groups of the board.
- **Take:** a Technical takes an unassigned ticket. If two try at the same moment, the first wins and the other is told. A Technical cannot give it back.
- Only Administrators assign tickets or change an existing assignee.
- Technicals and Administrators close and reopen tickets by changing the status.
- Administrators delete and restore tickets. Deleted content is hidden, never erased.
- The trash lists what can be restored on its own: what would return with its board or ticket is not listed. A restored group comes back empty, because its tickets were moved. A board comes back only while no other board has its name.
- A subitem is deleted and restored like a ticket, under a ticket that is not deleted.
- If the assignee loses access or is deactivated, the ticket keeps the name until an Administrator reassigns it.

### Search and filters

- On the board, search finds tickets by title or number, ignoring case.
- Filters: status, priority and assignee, including "Unassigned" and "Me". Several values of one filter widen it; different filters narrow it.
- Groups with no matching ticket are hidden while searching or filtering, and an empty result says so.
- The choice stays in the address, so a reload keeps it.
- Results never include a ticket the person could not otherwise see.
- Subitems and custom columns are not searched or filtered.

### Subitems

- Created and edited by Technicals and Administrators. One level only.
- Have a title, status, priority and assignee, with the same taking and assigning rules.
- A User sees the subitems of their own tickets and cannot change them.
- Deleting a ticket hides its subitems; restoring it brings them back.
- They show under their ticket in the table, opened with a button, and in its panel, where they are added. A subitem has no description or custom values. From 2B it has a panel of its own (see `spec-2b.md`).
- A new one starts as New with no assignee, and takes the company's next number.

### Custom columns

- Administrators add, rename, order and remove them per board.
- Types: Text, Number, Date, Person, Timeline (start and end date). File arrives in 2B. Status and Priority are the built-in fields above.
- A Person column takes anyone with access to the company: its Users and Technicals, and every Administrator.
- Text holds up to 1,000 characters. A number has up to 15 digits before the point and 6 after. A timeline needs both dates, the end not before the start.
- Technicals and Administrators edit the values. Users see the values of their own tickets.
- Removing a column hides it and keeps its values.

### Archived companies

Administrators can read their boards. Nobody can change anything in them.

## Audit

Every change writes an entry in the same transaction, with the fields that changed. New actions: `folder.created|updated|deleted`, `board.created|updated|deleted|restored`, `group.created|updated|deleted|restored`, `status.created|updated|deleted`, `column.created|updated|deleted`, `ticket.created|updated|taken|assigned|moved|deleted|restored`. Subitems use the `ticket.*` actions.

Opening a board or a ticket writes `board.viewed` or `ticket.viewed`, recorded by the server when it returns the data.

## Access

Row-level security enforces company isolation and, for Users, that only their own tickets, subitems and column values are visible. The service checks permission as well.

## Tests

Every service keeps the four checks of stage 1: works for the allowed role, fails for each other role, writes the right entry, and changes nothing if the entry fails. Also:

- A User cannot read another person's ticket in the same company, by address or by calling the server.
- Two simultaneous "take" attempts give one winner.
- Journeys, on desktop and phone: an Administrator sets up a board; a User opens a ticket; a Technical takes and resolves it; the User sees the new status; another User does not see it.

## Not in 2A

Comments, files, live updates, Kanban, Calendar and Timeline views, SLA, notifications, dashboards, audit panel, sorting, drag and drop (items are moved with a menu), bulk editing, import from monday.
