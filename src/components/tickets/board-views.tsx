"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { readFilters, writeFilters } from "@/lib/ticket-filter";
import type { listTickets } from "@/server/tickets/service";
import { Calendar } from "./calendar";
import { Kanban } from "./kanban";
import { Timeline } from "./timeline";
import { TicketGroups } from "./ticket-groups";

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
      <div role="group" aria-label={t("views")} className="flex gap-1">
        {([undefined, "kanban", "calendar", "timeline"] as const).map((option) => (
          <Button
            key={option ?? "table"}
            variant={view === option ? "secondary" : "ghost"}
            size="sm"
            aria-pressed={view === option}
            onClick={() => show(option)}
          >
            {t(option ?? "table")}
          </Button>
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
