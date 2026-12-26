"use client";

import { useTranslations } from "next-intl";
import { type Filters, isFiltering } from "@/lib/ticket-filter";
import type { listTickets } from "@/server/tickets/service";
import { FilterBar } from "./filter-bar";

type Props = {
  table: Awaited<ReturnType<typeof listTickets>>;
  filters: Filters;
  me: string;
  /** How many tickets the search and filters left. */
  found: number;
};

/** The search and filters above a view, and what they found. */
export function BoardFilters({ table, filters, me, found }: Props) {
  const t = useTranslations("Tickets");
  const all = table.groups.flatMap((group) => group.tickets);
  const holders = new Map(
    all.flatMap((x) => (x.assignee && x.assignee.id !== me ? [[x.assignee.id, x.assignee]] : [])),
  );
  const people = [...holders.values()].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      {(all.length > 0 || isFiltering(filters)) && (
        <FilterBar filters={filters} statuses={table.statuses} people={people} hasSla={table.hasSla} />
      )}
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {isFiltering(filters) && (found > 0 ? t("count", { count: found }) : t("noMatch"))}
      </p>
    </>
  );
}
