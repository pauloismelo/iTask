"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useNow, useTranslations } from "next-intl";
import { useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";
import { updateTicketAction } from "@/app/(app)/w/[workspaceId]/b/[boardId]/actions";
import { FRESH, useFresh } from "@/components/boards/fresh";
import { LinkPending } from "@/components/shell/link-pending";
import { type BoardColor, FILL } from "@/lib/board-colors";
import { inKanbanOrder } from "@/lib/kanban";
import { slaMark } from "@/lib/sla";
import { matches, readFilters, writeFilters } from "@/lib/ticket-filter";
import type { listTickets } from "@/server/tickets/service";
import { Assignee } from "./controls";
import { BoardFilters } from "./board-filters";
import { SlaStateText } from "./sla-mark";
import { PRIORITY_COLOR, Tag } from "./tag";
import { useCanDrag } from "./use-can-drag";

type Table = Awaited<ReturnType<typeof listTickets>>;
type Props = { table: Table; path: string; canEdit: boolean; me: string };

/**
 * Changing a card's status. The card moves at once, and goes back by itself if the server does not
 * take it, with the reason on it.
 */
function useMove(statusOf: Map<string, string>) {
  const errors = useTranslations("TicketErrors");
  const [, startTransition] = useTransition();
  const [moves, addMove] = useOptimistic<Record<string, string>, [string, string]>({}, (now, [id, status]) => ({
    ...now,
    [id]: status,
  }));
  const [refused, setRefused] = useState<{ id: string; message: string }>();

  function move(id: string, statusId: string) {
    if ((moves[id] ?? statusOf.get(id)) === statusId) return;
    setRefused(undefined);
    startTransition(async () => {
      addMove([id, statusId]);
      const result = await updateTicketAction(id, { statusId }).catch(() => undefined);
      if (!result?.ok) setRefused({ id, message: errors(result ? result.code : "UNAVAILABLE") });
    });
  }

  return { statusOn: (id: string) => moves[id] ?? statusOf.get(id), move, refused };
}

/** One column for each status of the board. Subitems have no cards: they are seen in the panel. */
export function Kanban({ table: latest, path, canEdit, me }: Props) {
  // While a card is dragged the board holds still, or the card could be taken from under the
  // pointer. What arrives meanwhile is drawn when it is let go.
  const [drag, setDrag] = useState<{ id: string; table: Table }>();
  const table = drag?.table ?? latest;
  const fresh = useFresh(
    latest.groups
      .flatMap((group) => group.tickets)
      .map((ticket) => ({ id: ticket.id, version: JSON.stringify(ticket) })),
  );
  const t = useTranslations("Tickets");
  const priorities = useTranslations("Priorities");
  const id = useId();
  const filters = readFilters(new URLSearchParams(useSearchParams()), table.statuses, table.hasSla);
  // SLA states move with time.
  const now = useNow({ updateInterval: 30_000 }).getTime();
  const query = writeFilters(filters);
  const all = table.groups.flatMap((group) => group.tickets);
  const found = all.filter((ticket) => matches(ticket, filters, me, now));
  const groups = new Map(table.groups.map((group) => [group.id, group.name]));
  const { statusOn, move, refused } = useMove(new Map(all.map((ticket) => [ticket.id, ticket.statusId])));
  const drags = useCanDrag() && canEdit;
  const [over, setOver] = useState<string>();
  // A card changing column is drawn anew, so the list that had the focus gets it back.
  const focused = useRef<string>(undefined);
  useEffect(() => {
    const list = focused.current ? document.getElementById(focused.current) : null;
    if (list && list !== document.activeElement) list.focus();
  });
  return (
    <div className="flex flex-col gap-4">
      <BoardFilters table={table} filters={filters} me={me} found={found.length} />
      {/* A refusal of a card that is no longer in sight is still said. */}
      {refused && !found.some((ticket) => ticket.id === refused.id) && (
        <p role="alert" className="text-sm text-destructive">
          {refused.message}
        </p>
      )}
      {/* Focusable, so columns that do not fit can be reached by keyboard. */}
      <div
        role="region"
        aria-label={t("columnsOfStatus")}
        tabIndex={0}
        // Positioned, or the text for screen readers inside would widen the whole page.
        className="relative flex items-start gap-3 overflow-x-auto pb-2"
      >
        {table.statuses.map((status) => {
          const cards = inKanbanOrder(found.filter((ticket) => statusOn(ticket.id) === status.id));
          const heading = `${id}-${status.id}`;
          return (
            <section
              key={status.id}
              aria-labelledby={heading}
              data-over={over === status.id || undefined}
              className="flex w-72 shrink-0 flex-col gap-2 rounded-lg border bg-muted p-2 data-over:border-ring data-over:ring-2 data-over:ring-ring"
              onDragOver={(event) => {
                // Only a card of this board may be dropped.
                if (!drag) return;
                event.preventDefault();
                setOver(status.id);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(undefined);
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (drag) move(drag.id, status.id);
                setDrag(undefined);
                setOver(undefined);
              }}
            >
              <h2
                className={`flex items-center justify-between gap-2 rounded-sm px-3 py-2 text-sm font-semibold ${FILL[status.color as BoardColor]}`}
              >
                {/* The column is named by the status alone. */}
                <span id={heading} className="min-w-0 break-words">
                  {status.name}
                </span>
                <span>
                  <span aria-hidden>{cards.length}</span>
                  <span className="sr-only">{t("count", { count: cards.length })}</span>
                </span>
              </h2>
              <ul className="flex flex-col gap-2">
                {cards.map((ticket) => (
                  <li
                    key={ticket.id}
                    draggable={drags}
                    onDragStart={(event) => {
                      // Firefox starts no drag without data.
                      event.dataTransfer.setData("text/plain", `#${ticket.number}`);
                      event.dataTransfer.effectAllowed = "move";
                      focused.current = undefined;
                      setDrag({ id: ticket.id, table: latest });
                    }}
                    onDragEnd={() => {
                      setDrag(undefined);
                      setOver(undefined);
                    }}
                    data-fresh={fresh.has(ticket.id) || undefined}
                    className={`surface flex flex-col gap-1.5 p-3 text-sm transition-shadow hover:shadow-md [&_.control:not(:hover,:focus)]:border-transparent ${drags ? "cursor-grab" : ""} ${FRESH}`}
                  >
                    <span className="text-muted-foreground">#{ticket.number}</span>
                    <Link
                      href={`${path}/t/${ticket.id}${query ? `?${query}` : ""}`}
                      scroll={false}
                      // Dragging the title drags the card, not the address.
                      draggable={false}
                      className="font-medium break-words underline-offset-4 hover:text-primary hover:underline"
                    >
                      {ticket.title}
                      <LinkPending />
                    </Link>
                    <span className="flex flex-wrap items-center gap-2">
                      <Tag color={PRIORITY_COLOR[ticket.priority]}>{priorities(ticket.priority)}</Tag>
                      {ticket.sla && (
                        <span>
                          {t("sla")}: <SlaStateText state={slaMark(ticket.sla, now)} />
                        </span>
                      )}
                    </span>
                    <span className="break-words">
                      <Assignee
                        ticketId={ticket.id}
                        label={t("assigneeOf", { number: ticket.number })}
                        takeLabel={t("takeOf", { number: ticket.number })}
                        assignee={ticket.assignee}
                        people={canEdit && table.assignees.length ? table.assignees : undefined}
                        canTake={canEdit}
                      />
                    </span>
                    <span className="break-words text-muted-foreground">{groups.get(ticket.groupId)}</span>
                    {ticket.subitems.length > 0 && (
                      <span className="text-muted-foreground">
                        {t("subitemCount", { count: ticket.subitems.length })}
                      </span>
                    )}
                    {canEdit && (
                      <select
                        id={`${id}-move-${ticket.id}`}
                        aria-label={t("statusOf", { number: ticket.number })}
                        value={status.id}
                        onChange={(event) => move(ticket.id, event.target.value)}
                        onFocus={(event) => {
                          focused.current = event.target.id;
                        }}
                        onBlur={(event) => {
                          // Left by the person. A card taken away to another column does not say so.
                          if (event.target.isConnected) focused.current = undefined;
                        }}
                        className="control h-8 w-full pointer-coarse:h-11"
                      >
                        {table.statuses.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.name}
                          </option>
                        ))}
                      </select>
                    )}
                    {refused?.id === ticket.id && (
                      <span role="alert" className="text-destructive">
                        {refused.message}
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
