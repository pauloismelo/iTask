"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type DateTimeFormatOptions, useFormatter, useNow, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { FRESH, useFresh } from "@/components/boards/fresh";
import { LinkPending } from "@/components/shell/link-pending";
import { Button } from "@/components/ui/button";
import { covers, moved, monthDays, shiftMonth, todayIn } from "@/lib/calendar";
import type { CellValue, Timeline } from "@/lib/column";
import { inKanbanOrder } from "@/lib/kanban";
import { type Filters, matches, readFilters, writeFilters } from "@/lib/ticket-filter";
import type { listTickets } from "@/server/tickets/service";
import { BoardFilters } from "./board-filters";
import { DateButton, DatePanel } from "./date-panel";
import { Tag } from "./tag";
import { useCanDrag } from "./use-can-drag";
import { noDate, useReschedule } from "./use-reschedule";

type Table = Awaited<ReturnType<typeof listTickets>>;
type Ticket = Table["groups"][number]["tickets"][number];
type Column = Table["columns"][number];
type Props = { table: Table; path: string; canEdit: boolean; admin: boolean; me: string };

/** How many tickets a day shows before the rest are folded away. */
const SHOWN = 3;

/** A month, with each ticket on the days of the chosen Date or Timeline column. */
export function Calendar({ table: latest, path, canEdit, admin, me }: Props) {
  // While a ticket is dragged the month holds still, or it could be taken from under the pointer.
  // What was seen is also what the change is checked against.
  const [drag, setDrag] = useState<{ id: string; from?: string; seen?: CellValue; table: Table }>();
  const table = drag?.table ?? latest;
  const fresh = useFresh(
    latest.groups
      .flatMap((group) => group.tickets)
      .map((ticket) => ({ id: ticket.id, version: JSON.stringify(ticket) })),
  );
  const t = useTranslations("Calendar");
  const format = useFormatter();
  const columnId = useId();
  // SLA states move with time, and the filter goes by them.
  const now = useNow({ updateInterval: 30_000 }).getTime();
  const filters = readFilters(new URLSearchParams(useSearchParams()), table.statuses, table.hasSla);
  const query = writeFilters(filters);
  // The days unfolded to show all their tickets.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [over, setOver] = useState<string>();
  // The ticket whose date fields are open.
  const [editing, setEditing] = useState<string>();
  const drags = useCanDrag() && canEdit;

  const columns = table.columns.filter((column) => column.type === "DATE" || column.type === "TIMELINE");
  const column: Column | undefined = columns.find((c) => c.id === filters.column) ?? columns[0];
  const { valueOf: saved, reschedule, refused } = useReschedule(column?.id);
  // The carried ticket stays as it was picked up, even if a save of its own ends meanwhile.
  const valueOf = (ticket: Ticket) => (ticket.id === drag?.id ? drag.seen : saved(ticket));
  if (!column) {
    return (
      <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed p-8 text-sm">
        <CalendarDays aria-hidden className="size-8 text-muted-foreground" />
        <p className="text-muted-foreground">{t("noColumn")}</p>
        {admin && (
          <Link href={`${path}/settings`} className="link">
            {t("addColumn")}
          </Link>
        )}
      </div>
    );
  }

  const today = todayIn(table.board.timeZone);
  const month = filters.month ?? today.slice(0, 7);
  const all = table.groups.flatMap((group) => group.tickets);
  const found = inKanbanOrder(all.filter((ticket) => matches(ticket, filters, me, now)));
  const undated = found.filter((ticket) => valueOf(ticket) === undefined);
  const edited = canEdit ? all.find((ticket) => ticket.id === editing) : undefined;
  const statuses = new Map(table.statuses.map((status) => [status.id, status]));
  const written = (day: string, options: DateTimeFormatOptions) =>
    format.dateTime(new Date(`${day}T00:00:00Z`), { ...options, timeZone: "UTC" });
  const days = monthDays(month);

  // Read from the address itself: the drawing may be a step behind.
  function change(edit: Partial<Filters>) {
    const current = readFilters(new URLSearchParams(window.location.search), table.statuses);
    window.history.replaceState(null, "", `?${writeFilters({ ...current, ...edit })}`);
  }

  const item = (ticket: Ticket, day?: string, first = true) => {
    const status = statuses.get(ticket.statusId)!;
    return (
      <li
        key={ticket.id}
        draggable={drags}
        onDragStart={(event) => {
          // Firefox starts no drag without data.
          event.dataTransfer.setData("text/plain", `#${ticket.number}`);
          event.dataTransfer.effectAllowed = "move";
          setDrag({ id: ticket.id, from: day, seen: saved(ticket), table: latest });
        }}
        onDragEnd={() => {
          setDrag(undefined);
          setOver(undefined);
        }}
        data-fresh={fresh.has(ticket.id) || undefined}
        className={`flex items-baseline gap-1.5 rounded border bg-background px-1.5 py-1 text-foreground ${drags ? "cursor-grab" : ""} ${FRESH}`}
      >
        <Tag color={status.color}>
          <span className="sr-only">{status.name}</span>
        </Tag>
        <Link
          href={`${path}/t/${ticket.id}${query ? `?${query}` : ""}`}
          scroll={false}
          // Dragging the title drags the ticket, not the address.
          draggable={false}
          className="min-w-0 flex-1 break-words underline-offset-4 hover:underline"
        >
          <span className="text-muted-foreground">#{ticket.number}</span> {ticket.title}
          {/* Takes no width, or it would wrap onto a line of its own in a narrow day. */}
          <span className="inline-block w-0 whitespace-nowrap">
            <LinkPending />
          </span>
        </Link>
        {canEdit && (
          <DateButton ticket={ticket} first={first} open={editing === ticket.id} onOpen={() => setEditing(ticket.id)} />
        )}
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-4 text-sm">
      <BoardFilters table={table} filters={filters} me={me} found={found.length} />
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={columnId}>{t("column")}</label>
        <select
          id={columnId}
          value={column.id}
          onChange={(event) => change({ column: event.target.value })}
          className="control h-8 pointer-coarse:h-11"
        >
          {columns.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
        <span className="flex gap-1 sm:ml-auto">
          <Button
            variant="outline"
            size="sm"
            aria-label={t("previous")}
            onClick={() => change({ month: shiftMonth(month, -1) })}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button variant="outline" size="sm" onClick={() => change({ month: undefined })}>
            {t("today")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-label={t("next")}
            onClick={() => change({ month: shiftMonth(month, 1) })}
          >
            <ChevronRight aria-hidden />
          </Button>
        </span>
      </div>
      {edited && (
        <DatePanel
          boardId={table.board.id}
          ticket={edited}
          column={column}
          onRemove={() => reschedule(edited, column.type, noDate(column.type))}
          onClose={() => setEditing(undefined)}
        />
      )}
      {refused && (
        <p role="alert" className="text-destructive">
          #{refused.number}: {refused.message}
        </p>
      )}
      <h2 aria-live="polite" className="text-lg font-semibold">
        {written(`${month}-01`, { month: "long", year: "numeric" })}
      </h2>
      {/* One list for both sizes: a grid of weeks, and on a phone only the days that have tickets. */}
      <div>
        <div aria-hidden className="hidden grid-cols-7 text-muted-foreground md:grid">
          {days.slice(0, 7).map((day) => (
            <span key={day} className="p-1">
              {written(day, { weekday: "short" })}
            </span>
          ))}
        </div>
        <ol className="flex flex-col gap-2 md:grid md:grid-cols-7 md:gap-px md:rounded-lg md:border md:bg-border">
          {days.map((day) => {
            const tickets = found.filter((ticket) => covers(valueOf(ticket), day));
            const inMonth = day.startsWith(month);
            const shown = open.has(day) ? tickets : tickets.slice(0, SHOWN);
            return (
              <li
                key={day}
                aria-label={written(day, { dateStyle: "full" })}
                aria-current={day === today ? "date" : undefined}
                data-over={over === day || undefined}
                onDragOver={(event) => {
                  // Only a ticket of this board may be dropped.
                  if (!drag) return;
                  event.preventDefault();
                  setOver(day);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(undefined);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const ticket = all.find((x) => x.id === drag?.id);
                  if (drag && ticket && (column.type === "DATE" || column.type === "TIMELINE")) {
                    reschedule(ticket, column.type, moved(column.type, drag.seen, drag.from, day), drag.seen);
                  }
                  setDrag(undefined);
                  setOver(undefined);
                }}
                className={`min-w-0 flex-col gap-1 rounded-lg border p-1.5 md:flex md:min-h-24 md:rounded-none md:border-0 data-over:ring-2 data-over:ring-ring ${
                  inMonth ? "bg-background" : "bg-muted text-muted-foreground"
                } ${inMonth && tickets.length > 0 ? "flex" : "hidden"}`}
              >
                <span aria-hidden className="md:hidden">
                  {written(day, { weekday: "short", month: "short", day: "numeric" })}
                </span>
                <span
                  aria-hidden
                  className={`hidden w-6 rounded-full text-center md:block ${day === today ? "bg-primary font-bold text-primary-foreground" : ""}`}
                >
                  {Number(day.slice(8))}
                </span>
                {tickets.length > 0 && (
                  <ul className="flex flex-col gap-1">
                    {shown.map((ticket) => {
                      const value = valueOf(ticket);
                      const start = typeof value === "string" ? value : (value as Timeline).start;
                      return item(ticket, day, day === start || day === days[0]);
                    })}
                  </ul>
                )}
                {tickets.length > shown.length && (
                  <Button variant="ghost" size="xs" onClick={() => setOpen(new Set([...open, day]))}>
                    {t("more", { count: tickets.length - shown.length })}
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      </div>
      {undated.length > 0 && (
        <section aria-label={t("noDate")} className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-2">
          <h3 className="font-medium">
            {t("noDate")} <span className="text-muted-foreground">{undated.length}</span>
          </h3>
          <ul className="flex flex-col gap-1">{undated.map((ticket) => item(ticket))}</ul>
        </section>
      )}
    </div>
  );
}
