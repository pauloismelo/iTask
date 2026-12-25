# Stage 3C: Timeline view

**Status: approved by the product owner on 2026-12-25.** Tasks are in `tasks-3c.md`.

The third and last part of stage 3 (see `spec-3a.md`). When 3C is done, a board can also be seen as a timeline: one row for each ticket, with a bar from the start to the end of its dates. Everything from earlier parts keeps working.

## The view

- The board's choices become **Table**, **Kanban**, **Calendar** and **Timeline**.
- A list chooses which Date or Timeline column draws the bars. It starts with the first Timeline column in the board's order, or the first Date column if there is none. A column chosen on the Calendar or the Timeline is kept when switching between them.
- A board with no Date or Timeline column says so. An Administrator is offered the board's settings.
- Search and filters apply and are kept when switching views. Switching view, column, scale or period writes nothing to the activity log.

## Scales and period

| Scale | Shows | Starts at | Previous and next move by |
| --- | --- | --- | --- |
| **Weeks** (default) | 6 weeks, one column for each day, weekends shaded | The Monday of the week before today | 4 weeks |
| **Months** | 12 months | The month before the current one | 3 months |

**Today** returns to the starting period. Today is marked with a line, following the company's time zone. The scale and period stay in the address with the view and column, so a reload or a shared link keeps them.

## Rows and bars

- Rows are under the board's groups, in the board's order, each with its name and color. A group can be closed; this is not remembered after a reload.
- Within a group, rows are ordered by start date, then priority, then number.
- A row shows the ticket's number and title, which stay in sight while the timeline scrolls sideways, and opens the usual panel. Closing it returns to the same period.
- A bar has the color of the ticket's status. The status and the two dates are also named for screen readers.
- A Date column gives a bar of one day.
- A bar that goes past either side of the period is cut at the edge.
- Only tickets with a day in the period have a row. A line above says how many are before it and how many after.
- Tickets with no date in the chosen column are listed below, under **No date**, with their number.
- Subitems have no custom columns, so they are not on the Timeline.

## Changing dates

For Technicals and Administrators, on the **Weeks** scale:

- Dragging a bar moves it, keeping its length.
- Dragging either end of a Timeline bar changes its start or its end. The end cannot go before the start: the bar stops at one day. A Date bar has no ends to drag.
- Dragging a ticket from **No date** to a day gives it that day.

On both scales, each ticket has the button that opens its date fields, as on the Calendar, by keyboard and on a phone. The **Months** scale has no dragging: a day is too narrow there to drop on.

A change over someone else's is refused, the bar goes back and says why. Users, and everyone in an archived company, can only open tickets.

## On a phone

The same timeline, scrolling sideways inside the page, with a narrow column of numbers and titles that stays in sight. Dragging is off, so that a finger can scroll. Dates are changed by the button. The page is never wider than the screen.

## Live updates

The Timeline follows other people's changes as the other views do: rows appear, move and disappear, and are highlighted. An update does not interrupt a bar being dragged or stretched, or what is being typed in a date field.

## Data, audit and access

No new tables or audit actions. A changed date writes `ticket.updated`, as from the table. Row-level security already decides which tickets a person gets; the server checks permission for every change.

## Tests

The four checks of stage 1 for any service that changes data. Also:

- A User's Timeline holds only their own tickets, and offers no way to change them.
- Bars are in the right place across months and years, and are cut at the edges of the period.
- Moving keeps the length; stretching an end changes only that date and never crosses the other.
- A day never shifts with the time zone of the person or the server.
- Journeys, on desktop and phone: a Technical changes a ticket's dates and the User sees the new bar; a reload keeps the view, column, scale and period.

## Not in 3C

Dependencies between tickets, milestones, progress, critical path, a day or hour scale, dragging a ticket to another group, ordering rows by hand, several columns at once, holidays and business days, export.
