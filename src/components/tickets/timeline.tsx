"use client";

import { ChartGantt, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type DateTimeFormatOptions, useFormatter, useNow, useTranslations } from "next-intl";
import { type CSSProperties, type DragEvent, useId, useState } from "react";
import { FRESH, useFresh } from "@/components/boards/fresh";
import { LinkPending } from "@/components/shell/link-pending";
import { Button } from "@/components/ui/button";
import { SWATCH } from "@/lib/board-colors";
import type { CellValue } from "@/lib/column";
import { moved, todayIn } from "@/lib/calendar";
import { inKanbanOrder } from "@/lib/kanban";
import { type Filters, matches, readFilters, writeFilters } from "@/lib/ticket-filter";
import { addDays, daysBetween, periodOf, place, type Scale, shiftPeriod, spanOf, stretched } from "@/lib/timeline";
import type { listTickets } from "@/server/tickets/service";
import { BoardFilters } from "./board-filters";
import { DateButton, DatePanel } from "./date-panel";
import { Tag } from "./tag";
import { useCanDrag } from "./use-can-drag";
import { noDate, useReschedule } from "./use-reschedule";

type Table = Awaited<ReturnType<typeof listTickets>>;
type Ticket = Table["groups"][number]["tickets"][number];
type Props = { table: Table; path: string; canEdit: boolean; admin: boolean; me: string };
/** What is being carried: a whole bar, one of its ends, or a ticket that has no date yet. */
type Drag = {
  id: string;
  side?: "start" | "end";
  from?: string;
  over?: string;
  seen?: CellValue;
  table: Table;
};

/** The width of a day, in rem. A month has to fit many. */
const DAY_WIDTH: Record<Scale, number> = { weeks: 2, months: 0.2 };
/** The column of names, which stays while the days scroll. Narrow on a phone. */
const NAMES = "sticky left-0 z-20 w-36 shrink-0 border-r bg-background px-2 sm:w-64";

/** One row for each ticket, with a bar over the days of the chosen Date or Timeline column. */
export function Timeline({ table: latest, path, canEdit, admin, me }: Props) {
  // While something is carried the Timeline holds still, or it could be taken from under the
  // pointer. What was seen is also what the change is checked against.
  const [drag, setDrag] = useState<Drag>();
  const table = drag?.table ?? latest;
  const fresh = useFresh(
    latest.groups
      .flatMap((group) => group.tickets)
      .map((ticket) => ({ id: ticket.id, version: JSON.stringify(ticket) })),
  );
  const [editing, setEditing] = useState<string>();
  const canDrag = useCanDrag() && canEdit;
  const t = useTranslations("Timeline");
  const format = useFormatter();
  const id = useId();
  // SLA states move with time, and the filter goes by them.
  const now = useNow({ updateInterval: 30_000 }).getTime();
  const filters = readFilters(new URLSearchParams(useSearchParams()), table.statuses, table.hasSla);
  const query = writeFilters(filters);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());

  const columns = table.columns.filter((column) => column.type === "DATE" || column.type === "TIMELINE");
  const column =
    columns.find((c) => c.id === filters.column) ?? columns.find((c) => c.type === "TIMELINE") ?? columns[0];
  const { valueOf: saved, reschedule, refused } = useReschedule(column?.id);
  // The carried ticket stays as it was picked up, even if a save of its own ends meanwhile.
  const valueOf = (ticket: Ticket) => (ticket.id === drag?.id ? drag.seen : saved(ticket));
  if (!column) {
    return (
      <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed p-8 text-sm">
        <ChartGantt aria-hidden className="size-8 text-muted-foreground" />
        <p className="text-muted-foreground">{t("noColumn")}</p>
        {admin && (
          <Link href={`${path}/settings`} className="link">
            {t("addColumn")}
          </Link>
        )}
      </div>
    );
  }

  const scale: Scale = filters.scale ?? "weeks";
  const today = todayIn(table.board.timeZone);
  const period = periodOf(scale, today, filters.from);
  const width = DAY_WIDTH[scale];
  const rem = (days: number) => `${days * width}rem`;
  const all = table.groups.flatMap((group) => group.tickets);
  const found = inKanbanOrder(all.filter((ticket) => matches(ticket, filters, me, now)));
  const edited = canEdit ? all.find((ticket) => ticket.id === editing) : undefined;
  // A day is too narrow in months to drop on.
  const drags = canDrag && scale === "weeks";
  const dated = found.flatMap((ticket) => {
    const span = spanOf(valueOf(ticket));
    return span ? [{ ticket, span, at: place(span, period) }] : [];
  });
  const undated = found.filter((ticket) => !valueOf(ticket));
  const before = dated.filter((row) => row.at === "before").length;
  const after = dated.filter((row) => row.at === "after").length;
  const statuses = new Map(table.statuses.map((status) => [status.id, status]));
  const written = (day: string, options: DateTimeFormatOptions) =>
    format.dateTime(new Date(`${day}T00:00:00Z`), { ...options, timeZone: "UTC" });
  const medium = (day: string) => written(day, { dateStyle: "medium" });

  // Read from the address itself: the drawing may be a step behind.
  function change(edit: Partial<Filters>) {
    const current = readFilters(new URLSearchParams(window.location.search), table.statuses);
    window.history.replaceState(null, "", `?${writeFilters({ ...current, ...edit })}`);
  }

  // The heading of the days: each day of the weeks, or each month as wide as its days.
  const headings = Array.from({ length: period.days }, (_, at) => addDays(period.first, at)).filter(
    (day) => scale === "weeks" || day.endsWith("-01"),
  );
  // Weekends are shaded in weeks, which start on a Monday.
  const track: CSSProperties = {
    width: rem(period.days),
    ...(scale === "weeks" && {
      backgroundImage: `repeating-linear-gradient(to right, transparent 0 ${rem(5)}, var(--muted) ${rem(5)} ${rem(7)})`,
    }),
  };
  const todayAt = daysBetween(period.first, today);
  const todayLine = todayAt >= 0 && todayAt < period.days && (
    <span
      aria-hidden
      data-testid="today"
      className="absolute inset-y-0 w-px bg-red-500"
      style={{ left: rem(todayAt + 0.5) }}
    />
  );

  /** The day under the pointer, or none over the names. */
  function dayAt(event: DragEvent) {
    // The days of the heading, which the rows line up with.
    const days = document.getElementById(`${id}-days`)!;
    const box = days.getBoundingClientRect();
    // The names lie over the days that have scrolled past them.
    const names = days.previousElementSibling!.getBoundingClientRect();
    if (event.clientX < names.right) return undefined;
    const at = Math.floor(((event.clientX - box.left) / box.width) * period.days);
    return addDays(period.first, Math.min(Math.max(at, 0), period.days - 1));
  }

  function carry(event: DragEvent, ticket: Ticket, side?: "start" | "end") {
    event.stopPropagation();
    // Firefox starts no drag without data.
    event.dataTransfer.setData("text/plain", `#${ticket.number}`);
    event.dataTransfer.effectAllowed = "move";
    const seen = saved(ticket);
    setDrag({ id: ticket.id, side, from: seen ? dayAt(event) : undefined, seen, table: latest });
  }

  /** What the carried ticket's value becomes if let go on this day. */
  function carried(ticket: Ticket, to: string) {
    if (drag!.side) return stretched(spanOf(drag!.seen)!, drag!.side, to);
    return moved(column!.type as "DATE" | "TIMELINE", drag!.seen, drag!.from, to);
  }

  const button = (ticket: Ticket) =>
    canEdit && <DateButton ticket={ticket} open={editing === ticket.id} onOpen={() => setEditing(ticket.id)} />;

  const name = (ticket: Ticket) => (
    <Link
      href={`${path}/t/${ticket.id}${query ? `?${query}` : ""}`}
      scroll={false}
      draggable={false}
      className="min-w-0 flex-1 break-words underline-offset-4 hover:underline"
    >
      <span className="text-muted-foreground">#{ticket.number}</span> {ticket.title}
      <LinkPending />
    </Link>
  );

  return (
    <div className="flex flex-col gap-4 text-sm">
      <BoardFilters table={table} filters={filters} me={me} found={found.length} />
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`${id}-column`}>{t("column")}</label>
        <select
          id={`${id}-column`}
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
        <span role="group" aria-label={t("scale")} className="flex gap-1">
          {(["weeks", "months"] as const).map((option) => (
            <Button
              key={option}
              variant={scale === option ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={scale === option}
              // The other scale starts around today: a start means little across them.
              onClick={() => change({ scale: option === "months" ? "months" : undefined, from: undefined })}
            >
              {t(option)}
            </Button>
          ))}
        </span>
        <span className="flex gap-1 sm:ml-auto">
          <Button
            variant="outline"
            size="sm"
            aria-label={t("previous")}
            onClick={() => change({ from: shiftPeriod(scale, period.first, -1) })}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button variant="outline" size="sm" onClick={() => change({ from: undefined })}>
            {t("today")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-label={t("next")}
            onClick={() => change({ from: shiftPeriod(scale, period.first, 1) })}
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
        {medium(period.first)} – {medium(period.last)}
      </h2>
      {before + after > 0 && <p className="text-muted-foreground">{t("outside", { before, after })}</p>}
      {/* Focusable, so days that do not fit can be reached by keyboard. */}
      <div role="region" aria-label={t("rows")} tabIndex={0} className="surface relative overflow-x-auto">
        <div
          className="w-max"
          onDragOver={(event) => {
            // Only something of this board, and only over the days.
            const day = drag && dayAt(event);
            if (!day) return;
            event.preventDefault();
            if (day !== drag.over) setDrag({ ...drag, over: day });
          }}
          onDrop={(event) => {
            event.preventDefault();
            const day = dayAt(event);
            const ticket = all.find((x) => x.id === drag?.id);
            if (day && ticket) reschedule(ticket, column.type, carried(ticket, day), drag!.seen);
            setDrag(undefined);
          }}
        >
          <div aria-hidden className="flex border-b text-muted-foreground">
            <span className={NAMES} />
            <span id={`${id}-days`} className="relative flex" style={{ width: rem(period.days) }}>
              {/* Here too: a period may have no rows to draw the line on. */}
              {todayLine}
              {headings.map((day, at) => (
                <span
                  key={day}
                  data-testid={scale === "weeks" ? "day" : undefined}
                  className={`shrink-0 overflow-hidden py-1 text-center text-xs ${day === today ? "font-bold text-foreground" : ""}`}
                  style={{
                    width: rem(scale === "weeks" ? 1 : daysBetween(day, headings[at + 1] ?? addDays(period.last, 1))),
                  }}
                >
                  {scale === "weeks" ? (
                    <>
                      {/* The month is said where the period and each month start. */}
                      <span className="block h-4">
                        {at === 0 || day.endsWith("-01") ? written(day, { month: "short" }) : ""}
                      </span>
                      {Number(day.slice(8))}
                    </>
                  ) : (
                    written(day, { month: "short" })
                  )}
                </span>
              ))}
            </span>
          </div>
          {table.groups.map((group) => {
            const rows = dated
              .filter((row) => row.ticket.groupId === group.id && typeof row.at === "object")
              // By start; the sort keeps the order by priority and number within a day.
              .sort((a, b) => a.span.start.localeCompare(b.span.start));
            const shown = !closed.has(group.id);
            return (
              <section key={group.id} aria-label={group.name} className="border-b last:border-b-0">
                <h3 className="sticky left-0 w-max px-2 py-1 font-medium">
                  <button
                    type="button"
                    aria-expanded={shown}
                    className="flex cursor-pointer items-center gap-1.5"
                    onClick={() => {
                      const next = new Set(closed);
                      if (!next.delete(group.id)) next.add(group.id);
                      setClosed(next);
                    }}
                  >
                    {shown ? (
                      <ChevronDown aria-hidden className="size-4" />
                    ) : (
                      <ChevronRight aria-hidden className="size-4" />
                    )}
                    <Tag color={group.color}>{group.name}</Tag>
                    <span className="text-muted-foreground">{rows.length}</span>
                  </button>
                </h3>
                {shown && rows.length > 0 && (
                  <ul>
                    {rows.map(({ ticket, span, at }) => {
                      const status = statuses.get(ticket.statusId)!;
                      // While it is carried, the bar shows where it would go.
                      const preview = drag?.id === ticket.id && drag.over ? spanOf(carried(ticket, drag.over))! : span;
                      const placed = place(preview, period);
                      const bar = typeof placed === "string" ? (at as Exclude<typeof at, string>) : placed;
                      return (
                        <li
                          key={ticket.id}
                          data-fresh={fresh.has(ticket.id) || undefined}
                          className={`flex border-t ${FRESH}`}
                        >
                          {/* The names have a background of their own, so they are colored too. */}
                          <span
                            data-fresh={fresh.has(ticket.id) || undefined}
                            className={`${NAMES} flex items-center gap-1 py-1 ${FRESH}`}
                          >
                            {name(ticket)}
                            {button(ticket)}
                          </span>
                          <span className="relative min-h-8" style={track}>
                            {todayLine}
                            <span
                              role="img"
                              aria-label={t("bar", {
                                status: status.name,
                                start: medium(preview.start),
                                end: medium(preview.end),
                              })}
                              draggable={drags}
                              onDragStart={(event) => carry(event, ticket)}
                              onDragEnd={() => setDrag(undefined)}
                              className={`absolute inset-y-1.5 z-10 flex min-w-1.5 justify-between ${SWATCH[status.color as keyof typeof SWATCH]} ${
                                bar.cutStart ? "" : "rounded-l-md"
                              } ${bar.cutEnd ? "" : "rounded-r-md"} ${drags ? "cursor-grab" : ""}`}
                              style={{ left: rem(bar.offset), width: rem(bar.length) }}
                            >
                              {/* The ends of a Timeline, where they are in sight. */}
                              {drags &&
                                column.type === "TIMELINE" &&
                                (["start", "end"] as const).map((side) => (
                                  <span
                                    key={side}
                                    data-testid={`${side}-handle`}
                                    draggable
                                    onDragStart={(event) => carry(event, ticket, side)}
                                    onDragEnd={() => setDrag(undefined)}
                                    className={`w-2 cursor-ew-resize bg-black/25 ${
                                      side === "start" ? "rounded-l-md" : "rounded-r-md"
                                    } ${(side === "start" ? bar.cutStart : bar.cutEnd) ? "invisible" : ""}`}
                                  />
                                ))}
                            </span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      </div>
      {undated.length > 0 && (
        <section aria-label={t("noDate")} className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-2">
          <h3 className="font-medium">
            {t("noDate")} <span className="text-muted-foreground">{undated.length}</span>
          </h3>
          <ul className="flex flex-col gap-1">
            {undated.map((ticket) => (
              <li
                key={ticket.id}
                draggable={drags}
                onDragStart={(event) => carry(event, ticket)}
                onDragEnd={() => setDrag(undefined)}
                data-fresh={fresh.has(ticket.id) || undefined}
                className={`flex items-baseline gap-1.5 rounded border bg-background px-1.5 py-1 ${drags ? "cursor-grab" : ""} ${FRESH}`}
              >
                <Tag color={statuses.get(ticket.statusId)!.color}>
                  <span className="sr-only">{statuses.get(ticket.statusId)!.name}</span>
                </Tag>
                {name(ticket)}
                {button(ticket)}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
