# Stage 3B: Calendar view

**Status: approved by the product owner on 2026-12-25.** Tasks are in `tasks-3b.md`.

The second part of stage 3 (see `spec-3a.md`). When 3B is done, a board can also be seen as a month, with its tickets on the days of a Date or Timeline column. Everything from earlier parts keeps working.

## The view

- The board's choices become **Table**, **Kanban** and **Calendar**.
- A list chooses which Date or Timeline column places the tickets. It starts with the first one in the board's order.
- One month at a time, with buttons for the previous and next month and **Today**. It starts at the current month. Weeks start on Monday. Today is marked, following the company's time zone.
- The view, month and column stay in the address, so a reload or a shared link keeps them.
- A board with no Date or Timeline column says so. An Administrator is offered the board's settings.
- Search and filters apply and are kept when switching views. Switching view, month or column writes nothing to the activity log.

## Tickets on a day

- A ticket shows its number, title and the color of its status, which is also named for screen readers. It opens in the usual panel, and closing it returns to the same month.
- A Timeline puts the ticket on every day from its start to its end, including the days of other months that are within it.
- Within a day, tickets are ordered by priority, then number. A day shows three; the rest are behind **N more**.
- Tickets with no date in the chosen column are listed below the month, under **No date**, with their number.
- Subitems have no custom columns, so they are not on the Calendar.

On a phone, the month is a list of the days that have tickets.

## Changing a date

For Technicals and Administrators:

- Dragging a ticket to another day changes its date. A Timeline moves whole, keeping its length.
- Dragging a ticket from **No date** to a day gives it that date. For a Timeline, start and end are that day.
- Each ticket also has a button that opens its date fields, by keyboard and on a phone. There the date can be changed, a Timeline's start and end set apart, and the date removed.
- If someone else changed the date since the screen showed it, the change is refused, the ticket goes back and says why, as with any typed value.

Dragging is off on a phone. Users, and everyone in an archived company, can only open tickets.

## Live updates

The Calendar follows other people's changes as the other views do: tickets appear, move and disappear, and are highlighted. An update does not interrupt a drag or what is being typed in a date field.

## Data, audit and access

No new tables or audit actions. A changed date writes `ticket.updated`, as from the table. Row-level security already decides which tickets a person gets; the server checks permission for every change.

## Tests

The four checks of stage 1 for any service that changes data. Also:

- A User's Calendar holds only their own tickets, and offers no way to change them.
- A Timeline covers each of its days, across months and years; moving it keeps its length.
- A day never shifts with the time zone of the person or the server.
- Journeys, on desktop and phone: a Technical changes a ticket's date and the User sees it on the new day; a reload keeps the view, month and column.

## Not in 3B

Week or day views, times of day, creating a ticket from a day, resizing a Timeline by dragging its ends, several columns at once, holidays and business days, a due date field, Timeline view (3C).
