"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type DateTimeFormatOptions, useFormatter, useTranslations } from "next-intl";
import { useCallback, useId, useOptimistic, useState, useTransition } from "react";
import { setValueAction } from "@/app/(app)/w/[workspaceId]/b/[boardId]/actions";
import { FRESH, useFresh } from "@/components/boards/fresh";
import { LinkPending } from "@/components/shell/link-pending";
import { Button } from "@/components/ui/button";
import { covers, moved, monthDays, shiftMonth, todayIn } from "@/lib/calendar";
import type { CellValue, Timeline } from "@/lib/column";
import { inKanbanOrder } from "@/lib/kanban";
import { type Filters, matches, readFilters, writeFilters } from "@/lib/ticket-filter";
import type { listTickets } from "@/server/tickets/service";
import { BoardFilters } from "./board-filters";
import { ValueEditor } from "./controls";
import { Tag } from "./tag";
import { useCanDrag } from "./use-can-drag";

type Table = Awaited<ReturnType<typeof listTickets>>;
type Ticket = Table["groups"][number]["tickets"][number];
type Column = Table["columns"][number];
type Props = { table: Table; path: string; canEdit: boolean; admin: boolean; me: string };
type DateValue = string | Timeline;

/** How many tickets a day shows before the rest are folded away. */
const SHOWN = 3;

/** What the server takes for a ticket with no date: what was seen, and what removes one. */
const none = (type: string): DateValue => (type === "TIMELINE" ? { start: "", end: "" } : "");

/**
 * Changing a ticket's date. It moves at once, and goes back by itself if the server does not take
 * it, with the reason said.
 */
function useReschedule(columnId: string | undefined) {
  const errors = useTranslations("TicketErrors");
  const [, startTransition] = useTransition();
  const [moves, addMove] = useOptimistic<Record<string, CellValue | null>, [string, CellValue | null]>(
    {},
    (now, [id, value]) => ({ ...now, [id]: value }),
  );
  const [refused, setRefused] = useState<{ number: number; message: string }>();

  function reschedule(ticket: Ticket, type: string, next: DateValue) {
    const seen = ticket.values[columnId!] as DateValue | undefined;
    if (JSON.stringify(seen ?? none(type)) === JSON.stringify(next)) return;
    setRefused(undefined);
    startTransition(async () => {
      addMove([ticket.id, next === "" || (typeof next !== "string" && !next.start) ? null : next]);
      const result = await setValueAction(ticket.id, columnId!, next, seen ?? none(type)).catch(() => undefined);
      if (!result?.ok) {
        setRefused({ number: ticket.number, message: errors(result ? result.code : "UNAVAILABLE") });
      }
    });
  }

  const valueOf = (ticket: Ticket) => (ticket.id in moves ? (moves[ticket.id] ?? undefined) : ticket.values[columnId!]);
  return { valueOf, reschedule, refused };
}

/** A month, with each ticket on the days of the chosen Date or Timeline column. */
export function Calendar({ table: latest, path, canEdit, admin, me }: Props) {
  // While a ticket is dragged the month holds still, or it could be taken from under the pointer.
  // What was seen is also what the change is checked against.
  const [drag, setDrag] = useState<{ id: string; from?: string; table: Table }>();
  const table = drag?.table ?? latest;
  const fresh = useFresh(
    latest.groups
      .flatMap((group) => group.tickets)
      .map((ticket) => ({ id: ticket.id, version: JSON.stringify(ticket) })),
  );
  const t = useTranslations("Calendar");
  const format = useFormatter();
  const columnId = useId();
  const filters = readFilters(new URLSearchParams(useSearchParams()), table.statuses);
  const query = writeFilters(filters);
  // The days unfolded to show all their tickets.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [over, setOver] = useState<string>();
  // The ticket whose date fields are open.
  const [editing, setEditing] = useState<string>();
  // The same function at each drawing: a new one would be called again, and take the keyboard from
  // the date being typed.
  const focusOnOpen = useCallback((element: HTMLElement | null) => element?.focus(), []);
  const drags = useCanDrag() && canEdit;

  const columns = table.columns.filter((column) => column.type === "DATE" || column.type === "TIMELINE");
  const column: Column | undefined = columns.find((c) => c.id === filters.column) ?? columns[0];
  const { valueOf, reschedule, refused } = useReschedule(column?.id);
  if (!column) {
    return (
      <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed p-8 text-sm">
        <p className="text-muted-foreground">{t("noColumn")}</p>
        {admin && (
          <Link href={`${path}/settings`} className="underline underline-offset-4">
            {t("addColumn")}
          </Link>
        )}
      </div>
    );
  }

  const today = todayIn(table.board.timeZone);
  const month = filters.month ?? today.slice(0, 7);
  const all = table.groups.flatMap((group) => group.tickets);
  const found = inKanbanOrder(all.filter((ticket) => matches(ticket, filters, me)));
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

  const buttonOf = (ticket: Ticket) => `${columnId}-dates-${ticket.id}`;

  function close() {
    const ticket = edited;
    setEditing(undefined);
    // Back to the button it was opened from, wherever the ticket is now.
    if (ticket) requestAnimationFrame(() => document.getElementById(buttonOf(ticket))?.focus());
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
          setDrag({ id: ticket.id, from: day, table: latest });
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
          <Button
            // One button of a ticket is found again by the keyboard: a timeline has several.
            id={first ? buttonOf(ticket) : undefined}
            variant="ghost"
            size="icon-xs"
            aria-label={t("datesOf", { number: ticket.number })}
            aria-expanded={editing === ticket.id}
            onClick={() => setEditing(ticket.id)}
          >
            <span aria-hidden>✎</span>
          </Button>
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
          className="h-8 min-w-0 rounded-lg border border-input bg-background px-2"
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
            <span aria-hidden>‹</span>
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
            <span aria-hidden>›</span>
          </Button>
        </span>
      </div>
      {edited && (
        <section
          // Drawn anew for each ticket and column, which also brings the keyboard and the page to it.
          key={`${edited.id}-${column.id}`}
          aria-label={t("datesOf", { number: edited.number })}
          tabIndex={-1}
          ref={focusOnOpen}
          onKeyDown={(event) => event.key === "Escape" && close()}
          className="flex flex-col items-start gap-2 rounded-lg border p-3"
        >
          <h3 className="font-medium break-words">
            #{edited.number} {edited.title}
          </h3>
          <div className="w-full max-w-sm">
            <ValueEditor
              boardId={table.board.id}
              ticketId={edited.id}
              column={column}
              label={t("fieldOf", { column: column.name, number: edited.number })}
              value={edited.values[column.id]}
              people={[]}
            />
          </div>
          <span className="flex gap-2">
            {edited.values[column.id] !== undefined && (
              <Button
                variant="outline"
                size="sm"
                // Not leaving the field first: that would save it, then find the date changed.
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => reschedule(edited, column.type, none(column.type))}
              >
                {t("removeDate")}
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={close}>
              {t("close")}
            </Button>
          </span>
        </section>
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
                    reschedule(ticket, column.type, moved(column.type, ticket.values[column.id], drag.from, day));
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
                  className={`hidden w-6 rounded-full text-center md:block ${day === today ? "bg-foreground text-background" : ""}`}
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
