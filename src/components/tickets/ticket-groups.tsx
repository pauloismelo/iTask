"use client";

import { ChevronDown, ChevronRight, CornerDownRight } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { type CSSProperties, type FocusEvent, Fragment, type ReactNode, useState } from "react";
import { FRESH, useFresh } from "@/components/boards/fresh";
import { Button } from "@/components/ui/button";
import type { BoardColor } from "@/lib/board-colors";
import { slaMark } from "@/lib/sla";
import { isFiltering, matches, readFilters, writeFilters } from "@/lib/ticket-filter";
import type { listTickets } from "@/server/tickets/service";
import { Assignee, PriorityChoice, StatusChoice, TitleCell, ValueEditor } from "./controls";
import { FilterBar } from "./filter-bar";
import { SlaStateText } from "./sla-mark";
import { PRIORITY_COLOR, Pill } from "./tag";
import { ValueText } from "./value-text";

type Table = Awaited<ReturnType<typeof listTickets>>;

const TITLE: Record<BoardColor, string> = {
  slate: "text-slate-600 dark:text-slate-300",
  gray: "text-gray-600 dark:text-gray-300",
  blue: "text-blue-700 dark:text-blue-300",
  green: "text-green-700 dark:text-green-400",
  amber: "text-amber-700 dark:text-amber-300",
  red: "text-red-700 dark:text-red-400",
  purple: "text-purple-700 dark:text-purple-300",
  pink: "text-pink-700 dark:text-pink-300",
};

const BAR: Record<BoardColor, string> = {
  slate: "border-l-slate-500",
  gray: "border-l-gray-400",
  blue: "border-l-blue-500",
  green: "border-l-green-600",
  amber: "border-l-amber-500",
  red: "border-l-red-500",
  purple: "border-l-purple-500",
  pink: "border-l-pink-500",
};

/**
 * One table for each group, narrowed by the search and filters in the address. Below the large
 * breakpoint every row becomes a card, so the roles are spelled out: changing the display would
 * otherwise take the table away from screen readers.
 */
type Props = { table: Table; path: string; canEdit: boolean; me: string };

export function TicketGroups({ table, path, canEdit, me }: Props) {
  const t = useTranslations("Tickets");
  const priorities = useTranslations("Priorities");
  const format = useFormatter();
  const filters = readFilters(new URLSearchParams(useSearchParams()), table.statuses, table.hasSla);
  // SLA states move with time.
  const now = useNow({ updateInterval: 30_000 }).getTime();
  const query = writeFilters(filters);
  // A refused take, kept here in case the filters no longer show its row.
  const [refused, setRefused] = useState<{ id: string; number: number; message: string }>();

  // Which tickets have their subitems open. It survives saving and opening a ticket.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const filtering = isFiltering(filters);
  const all = table.groups.flatMap((group) => group.tickets);
  const fresh = useFresh(
    all
      .flatMap((ticket) => [{ ...ticket, subitems: undefined }, ...ticket.subitems])
      .map((item) => ({ id: item.id, version: JSON.stringify(item) })),
  );
  // A row being typed in stays where it is, and in sight, even if someone else moves the ticket or
  // changes it so that the filters leave it out: drawing it elsewhere would lose what was typed.
  const [typing, setTyping] = useState<{ id: string; groupId: string }>();
  const kept = typing && table.groups.some((group) => group.id === typing.groupId) ? typing : undefined;
  const hold = (id: string, groupId: string) => ({
    onFocus: (event: FocusEvent) => {
      if (event.target instanceof HTMLInputElement) setTyping({ id, groupId });
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setTyping(undefined);
    },
  });
  const found = table.groups.map((group) => ({
    ...group,
    tickets: all
      .filter((ticket) => (ticket.id === kept?.id ? kept.groupId : ticket.groupId) === group.id)
      .filter((ticket) => ticket.id === kept?.id || matches(ticket, filters, me, now))
      .sort((a, b) => a.number - b.number),
  }));
  const shown = filtering ? found.filter((group) => group.tickets.length > 0) : found;
  const total = shown.reduce((sum, group) => sum + group.tickets.length, 0);
  const holders = new Map(
    all.flatMap((x) => (x.assignee && x.assignee.id !== me ? [[x.assignee.id, x.assignee]] : [])),
  );
  const people = [...holders.values()].sort((a, b) => a.name.localeCompare(b.name));
  const statuses = new Map(table.statuses.map((status) => [status.id, status]));
  const columns = [
    ["number", "lg:w-14"],
    ["title", ""],
    ["status", "lg:w-44"],
    ["priority", "lg:w-32"],
    ...(table.hasSla ? ([["sla", "lg:w-24"]] as const) : []),
    ["assignee", "lg:w-40"],
    ["requester", "lg:w-28"],
    ["created", "lg:w-28"],
  ] as const;
  type Column = (typeof columns)[number][0] | "sla";
  // The custom columns follow. Each widens the table, which then scrolls sideways.
  const custom = table.columns.map((column) => ({
    ...column,
    width: column.type === "TIMELINE" || column.type === "FILE" ? "lg:w-72" : "lg:w-40",
  }));
  const minimum = custom.reduce(
    (rem, column) => rem + (["TIMELINE", "FILE"].includes(column.type) ? 18 : 10),
    table.hasSla ? 68 : 62,
  );

  // On a card the column's name sits beside the value; in the table the heading says it.
  const labelled = (key: string, label: string, value: ReactNode) => (
    <td
      key={key}
      role="cell"
      className="flex gap-2 py-1 break-words lg:table-cell lg:border-r lg:px-2 lg:py-1 lg:align-middle lg:last:border-r-0 lg:[&_.control:not(:hover,:focus)]:border-transparent dark:lg:[&_.control:not(:hover,:focus)]:bg-transparent"
    >
      <span className="w-24 shrink-0 text-muted-foreground lg:hidden">{label}</span>
      <span className="min-w-0 flex-1">{value}</span>
    </td>
  );
  const cell = (column: Column, value: ReactNode) => labelled(column, t(column), value);

  return (
    <div className="flex flex-col gap-4">
      {(all.length > 0 || filtering) && (
        <FilterBar filters={filters} statuses={table.statuses} people={people} hasSla={table.hasSla} />
      )}
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {filtering && (total > 0 ? t("count", { count: total }) : t("noMatch"))}
      </p>
      {refused && !shown.some((group) => group.tickets.some((x) => x.id === refused.id)) && (
        <p role="alert" className="text-sm text-destructive">
          #{refused.number}: {refused.message}
        </p>
      )}
      {shown.map((group) => (
        <details key={group.id} open className={`group surface border-l-4 ${BAR[group.color as BoardColor]}`}>
          <summary className="flex list-none items-center gap-2 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
            <ChevronRight
              aria-hidden
              className={`size-4 shrink-0 transition-transform group-open:rotate-90 ${TITLE[group.color as BoardColor]}`}
            />
            <h2 className={`min-w-0 text-base font-semibold break-words ${TITLE[group.color as BoardColor]}`}>
              {group.name}
            </h2>
            <span className="shrink-0 text-sm text-muted-foreground">
              {t("count", { count: group.tickets.length })}
            </span>
          </summary>
          {/* The region is focusable, so columns that do not fit can be reached by keyboard. */}
          {group.tickets.length === 0 ? (
            <p className="border-t p-3 text-sm text-muted-foreground">{t("emptyGroup")}</p>
          ) : (
            <div
              role="region"
              aria-label={t("scroll", { group: group.name })}
              tabIndex={0}
              className="lg:overflow-x-auto"
            >
              <table
                role="table"
                aria-label={group.name}
                className="block w-full text-sm lg:table lg:min-w-(--table-min) lg:table-fixed"
                style={{ "--table-min": `${minimum}rem` } as CSSProperties}
              >
                <thead role="rowgroup" className="sr-only lg:not-sr-only lg:table-header-group">
                  <tr role="row" className="border-y bg-muted/60 text-left text-xs text-muted-foreground">
                    {columns.map(([column, width]) => (
                      <th
                        key={column}
                        role="columnheader"
                        scope="col"
                        className={`border-r px-2 py-2 font-semibold last:border-r-0 ${width}`}
                      >
                        {t(column)}
                      </th>
                    ))}
                    {custom.map((column) => (
                      <th
                        key={column.id}
                        role="columnheader"
                        scope="col"
                        className={`border-r px-2 py-2 font-semibold break-words last:border-r-0 ${column.width}`}
                      >
                        {column.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody role="rowgroup" className="block lg:table-row-group">
                  {group.tickets.map((ticket) => {
                    const status = statuses.get(ticket.statusId)!;
                    const expanded = open.has(ticket.id);
                    return (
                      <Fragment key={ticket.id}>
                        <tr
                          role="row"
                          {...hold(ticket.id, group.id)}
                          data-fresh={fresh.has(ticket.id) || undefined}
                          className={`block border-t p-3 hover:bg-muted/50 lg:table-row lg:p-0 ${FRESH}`}
                        >
                          {cell("number", `#${ticket.number}`)}
                          {cell(
                            "title",
                            <span className="flex items-start gap-1">
                              {ticket.subitems.length > 0 && (
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  aria-expanded={expanded}
                                  aria-label={t("subitemsOf", { number: ticket.number, count: ticket.subitems.length })}
                                  onClick={() => toggle(ticket.id)}
                                >
                                  {expanded ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
                                  {ticket.subitems.length}
                                </Button>
                              )}
                              <TitleCell
                                ticketId={ticket.id}
                                number={ticket.number}
                                title={ticket.title}
                                href={`${path}/t/${ticket.id}${query ? `?${query}` : ""}`}
                                canEdit={canEdit}
                              />
                            </span>,
                          )}
                          {cell(
                            "status",
                            canEdit ? (
                              <StatusChoice
                                ticketId={ticket.id}
                                label={t("statusOf", { number: ticket.number })}
                                value={status.id}
                                statuses={table.statuses}
                              />
                            ) : (
                              <Pill color={status.color}>{status.name}</Pill>
                            ),
                          )}
                          {cell(
                            "priority",
                            canEdit ? (
                              <PriorityChoice
                                ticketId={ticket.id}
                                label={t("priorityOf", { number: ticket.number })}
                                value={ticket.priority}
                              />
                            ) : (
                              <Pill color={PRIORITY_COLOR[ticket.priority]}>{priorities(ticket.priority)}</Pill>
                            ),
                          )}
                          {table.hasSla &&
                            cell("sla", ticket.sla ? <SlaStateText state={slaMark(ticket.sla, now)} /> : "—")}
                          {cell(
                            "assignee",
                            <Assignee
                              ticketId={ticket.id}
                              label={t("assigneeOf", { number: ticket.number })}
                              takeLabel={t("takeOf", { number: ticket.number })}
                              assignee={ticket.assignee}
                              people={canEdit && table.assignees.length ? table.assignees : undefined}
                              canTake={canEdit}
                              onRefused={(message) => setRefused({ id: ticket.id, number: ticket.number, message })}
                            />,
                          )}
                          {cell("requester", ticket.requester.name)}
                          {cell(
                            "created",
                            format.dateTime(ticket.createdAt, { dateStyle: "medium", timeZone: table.board.timeZone }),
                          )}
                          {custom.map((column) =>
                            labelled(
                              column.id,
                              column.name,
                              canEdit ? (
                                <ValueEditor
                                  boardId={table.board.id}
                                  ticketId={ticket.id}
                                  column={column}
                                  label={t("valueOf", { column: column.name, number: ticket.number })}
                                  value={ticket.values[column.id]}
                                  people={table.people}
                                />
                              ) : (
                                <ValueText type={column.type} value={ticket.values[column.id]} />
                              ),
                            ),
                          )}
                        </tr>
                        {expanded &&
                          ticket.subitems.map((item) => {
                            const itemStatus = statuses.get(item.statusId)!;
                            return (
                              <tr
                                key={item.id}
                                role="row"
                                {...hold(ticket.id, group.id)}
                                data-fresh={fresh.has(item.id) || undefined}
                                className={`ml-4 block border-t border-l-2 bg-muted/40 p-3 lg:table-row lg:border-l-0 lg:p-0 ${FRESH}`}
                              >
                                {cell("number", `#${item.number}`)}
                                {cell(
                                  "title",
                                  <span className="flex items-start gap-1 lg:pl-6">
                                    <CornerDownRight
                                      aria-hidden
                                      className="mt-1 size-4 shrink-0 text-muted-foreground"
                                    />
                                    <TitleCell
                                      ticketId={item.id}
                                      number={item.number}
                                      title={item.title}
                                      href={`${path}/t/${item.id}${query ? `?${query}` : ""}`}
                                      canEdit={canEdit}
                                    />
                                  </span>,
                                )}
                                {cell(
                                  "status",
                                  canEdit ? (
                                    <StatusChoice
                                      ticketId={item.id}
                                      label={t("statusOf", { number: item.number })}
                                      value={itemStatus.id}
                                      statuses={table.statuses}
                                    />
                                  ) : (
                                    <Pill color={itemStatus.color}>{itemStatus.name}</Pill>
                                  ),
                                )}
                                {cell(
                                  "priority",
                                  canEdit ? (
                                    <PriorityChoice
                                      ticketId={item.id}
                                      label={t("priorityOf", { number: item.number })}
                                      value={item.priority}
                                    />
                                  ) : (
                                    <Pill color={PRIORITY_COLOR[item.priority]}>{priorities(item.priority)}</Pill>
                                  ),
                                )}
                                {/* Subitems have no SLA. */}
                                {table.hasSla && <td role="cell" className="hidden lg:table-cell" />}
                                {cell(
                                  "assignee",
                                  <Assignee
                                    ticketId={item.id}
                                    label={t("assigneeOf", { number: item.number })}
                                    takeLabel={t("takeOf", { number: item.number })}
                                    assignee={item.assignee}
                                    people={canEdit && table.assignees.length ? table.assignees : undefined}
                                    canTake={canEdit}
                                  />,
                                )}
                                {cell("requester", item.requester.name)}
                                {cell(
                                  "created",
                                  format.dateTime(item.createdAt, {
                                    dateStyle: "medium",
                                    timeZone: table.board.timeZone,
                                  }),
                                )}
                                {/* Subitems have no custom values; the table still needs the cells. */}
                                {custom.map((column) => (
                                  <td key={column.id} role="cell" className="hidden lg:table-cell" />
                                ))}
                              </tr>
                            );
                          })}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </details>
      ))}
    </div>
  );
}
