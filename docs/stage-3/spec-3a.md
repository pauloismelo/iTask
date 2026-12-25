# Stage 3A: Kanban view

**Status: approved by the product owner on 2026-12-25.** Tasks are in `tasks-3a.md`.

## Stage 3

Stage 3 adds other ways to see a board. It is delivered in three parts, each deployed and used before the next is specified.

| Part | Delivers |
| --- | --- |
| **3A** | Kanban |
| 3B | Calendar |
| 3C | Timeline |

Decided for the whole stage:

- Everyone who sees a board sees its views. A User sees only their own tickets and changes nothing.
- The Calendar and Timeline place a ticket by a Date or Timeline column of the board, chosen by the person looking. Tickets without a date are listed apart. No due date field is added.

This document specifies 3A only. When 3A is done, a board can be seen as a table or as a Kanban, and Technicals and Administrators can change a ticket's status by dragging its card.

## Switching views

- The board has two choices, **Table** and **Kanban**. Table is the default.
- The choice stays in the address, so a reload or a shared link keeps it.
- Search and filters apply to both views and are kept when switching.
- A ticket opens in the same panel over either view, and closing it returns to that view.
- Switching views is not opening the board again, so it writes nothing to the activity log.

## Columns

- One column for each status of the board, in the board's order, with its name, color and number of cards.
- A status with no card still shows. While searching or filtering, columns stay and may be empty.
- Columns sit side by side and scroll sideways when they do not fit.

## Cards

- A card shows the number, title, priority, assignee, group and, when there are any, how many subitems the ticket has.
- Subitems have no cards of their own. They are seen in the ticket's panel.
- Custom columns are not shown on cards.
- Cards are ordered by priority, Critical first, then by number. They cannot be ordered by hand.

## Changing a ticket

For Technicals and Administrators:

- Dragging a card to another column changes its status.
- Each card also has a status list that does the same, by keyboard and on a phone.
- A card can be taken, or assigned by an Administrator, as in the table.
- If the change is refused, the card goes back and says why.
- If two people move the same card, the last one wins, as with any choice from a list.

On a phone, dragging is off, so that a finger can scroll. The status list is used.

Users, and everyone in an archived company, can only open cards. New tickets are created with the same button as in the table.

## Live updates

The Kanban follows other people's changes as the table does (see `../stage-2/spec-2c.md`): cards appear, move and disappear, and are highlighted. An update does not interrupt a card being dragged.

## Data, audit and access

No new tables or audit actions. A status changed from a card writes `ticket.updated`, as from the table. Row-level security already decides which cards a person gets; the server checks permission for every change.

## Tests

The four checks of stage 1 for any service that changes data. Also:

- A User's Kanban holds only their own tickets, and offers no way to change them.
- Journeys, on desktop and phone: a Technical drags a ticket to another status (on a phone, chooses it from the list) and the User sees it move; search and filters carry between views; a reload keeps the view.

## Not in 3A

Calendar, Timeline, ordering cards by hand, lanes by group or person, limits of cards per column, choosing what a card shows, cards for subitems, saved views, dragging in the table.
