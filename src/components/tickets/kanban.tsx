"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { LinkPending } from "@/components/shell/link-pending";
import { inKanbanOrder } from "@/lib/kanban";
import { isFiltering, matches, readFilters, writeFilters } from "@/lib/ticket-filter";
import type { listTickets } from "@/server/tickets/service";
import { FilterBar } from "./filter-bar";
import { PRIORITY_COLOR, Tag } from "./tag";

type Table = Awaited<ReturnType<typeof listTickets>>;
type Props = { table: Table; path: string; me: string };

/** One column for each status of the board. Subitems have no cards: they are seen in the panel. */
export function Kanban({ table, path, me }: Props) {
  const t = useTranslations("Tickets");
  const priorities = useTranslations("Priorities");
  const id = useId();
  const filters = readFilters(new URLSearchParams(useSearchParams()), table.statuses);
  const query = writeFilters(filters);
  const all = table.groups.flatMap((group) => group.tickets);
  const found = all.filter((ticket) => matches(ticket, filters, me));
  const groups = new Map(table.groups.map((group) => [group.id, group.name]));
  const holders = new Map(
    all.flatMap((x) => (x.assignee && x.assignee.id !== me ? [[x.assignee.id, x.assignee]] : [])),
  );
  const people = [...holders.values()].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="flex flex-col gap-4">
      {(all.length > 0 || isFiltering(filters)) && (
        <FilterBar filters={filters} statuses={table.statuses} people={people} />
      )}
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {isFiltering(filters) && (found.length > 0 ? t("count", { count: found.length }) : t("noMatch"))}
      </p>
      {/* Focusable, so columns that do not fit can be reached by keyboard. */}
      <div
        role="region"
        aria-label={t("columnsOfStatus")}
        tabIndex={0}
        className="flex items-start gap-3 overflow-x-auto pb-2"
      >
        {table.statuses.map((status) => {
          const cards = inKanbanOrder(found.filter((ticket) => ticket.statusId === status.id));
          const heading = `${id}-${status.id}`;
          return (
            <section
              key={status.id}
              aria-labelledby={heading}
              className="flex w-64 shrink-0 flex-col gap-2 rounded-lg border bg-muted/40 p-2"
            >
              <h2 id={heading} className="flex items-center justify-between gap-2 text-sm font-medium">
                <Tag color={status.color}>{status.name}</Tag>
                <span
                  className="text-muted-foreground"
                  aria-label={t("cardsIn", { status: status.name, count: cards.length })}
                >
                  {cards.length}
                </span>
              </h2>
              <ul className="flex flex-col gap-2">
                {cards.map((ticket) => (
                  <li key={ticket.id} className="flex flex-col gap-1.5 rounded-lg border bg-background p-2 text-sm">
                    <span className="text-muted-foreground">#{ticket.number}</span>
                    <Link
                      href={`${path}/t/${ticket.id}${query ? `?${query}` : ""}`}
                      scroll={false}
                      className="font-medium break-words underline-offset-4 hover:underline"
                    >
                      {ticket.title}
                      <LinkPending />
                    </Link>
                    <span className="flex flex-wrap items-center gap-2">
                      <Tag color={PRIORITY_COLOR[ticket.priority]}>{priorities(ticket.priority)}</Tag>
                    </span>
                    <span className="break-words">{ticket.assignee?.name ?? t("unassigned")}</span>
                    <span className="break-words text-muted-foreground">{groups.get(ticket.groupId)}</span>
                    {ticket.subitems.length > 0 && (
                      <span className="text-muted-foreground">
                        {t("subitemCount", { count: ticket.subitems.length })}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
