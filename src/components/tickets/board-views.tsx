"use client";

import { CalendarDays, ChartGantt, SquareKanban, Table2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { readFilters, writeFilters } from "@/lib/ticket-filter";
import type { listTickets } from "@/server/tickets/service";
import { Calendar } from "./calendar";
import { Kanban } from "./kanban";
import { Timeline } from "./timeline";
import { TicketGroups } from "./ticket-groups";

const VIEWS = [
  [undefined, Table2],
  ["kanban", SquareKanban],
  ["calendar", CalendarDays],
  ["timeline", ChartGantt],
] as const;

type Props = {
  table: Awaited<ReturnType<typeof listTickets>>;
  path: string;
  canEdit: boolean;
  admin: boolean;
  me: string;
};

/** The board as a table, a Kanban, a Calendar or a Timeline, as the address says. Switching asks the server nothing. */
export function BoardViews(props: Props) {
  const t = useTranslations("Board");
  const tickets = useTranslations("Tickets");
  const view = readFilters(new URLSearchParams(useSearchParams()), props.table.statuses).view;

  function show(next: typeof view) {
    const current = readFilters(new URLSearchParams(window.location.search), props.table.statuses);
    const query = writeFilters({ ...current, view: next });
    window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
  }

  return (
    <>
      <div role="group" aria-label={t("views")} className="flex gap-1 overflow-x-auto border-b">
        {VIEWS.map(([option, Icon]) => (
          <button
            key={option ?? "table"}
            type="button"
            aria-pressed={view === option}
            onClick={() => show(option)}
            className="-mb-px flex shrink-0 items-center gap-1.5 border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-pressed:border-primary aria-pressed:font-semibold aria-pressed:text-foreground pointer-coarse:min-h-11"
          >
            <Icon aria-hidden className="size-4" />
            {t(option ?? "table")}
          </button>
        ))}
      </div>
      {view === "kanban" ? (
        <Kanban {...props} />
      ) : view === "calendar" ? (
        <Calendar {...props} />
      ) : view === "timeline" ? (
        <Timeline {...props} />
      ) : // A User with no ticket here reads no group at all.
      props.table.groups.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {tickets("emptyMine")}
        </p>
      ) : (
        <TicketGroups {...props} />
      )}
    </>
  );
}
