"use client";

import { useTranslations } from "next-intl";
import { useOptimistic, useState, useTransition } from "react";
import { setValueAction } from "@/app/(app)/w/[workspaceId]/b/[boardId]/actions";
import type { CellValue, Timeline } from "@/lib/column";
import type { listTickets } from "@/server/tickets/service";

type Ticket = Awaited<ReturnType<typeof listTickets>>["groups"][number]["tickets"][number];
type DateValue = string | Timeline;

/** What the server takes for a ticket with no date: what was seen, and what removes one. */
export const noDate = (type: string): DateValue => (type === "TIMELINE" ? { start: "", end: "" } : "");

/**
 * Changing a ticket's date. It moves at once, and goes back by itself if the server does not take
 * it, with the reason said. What the screen showed, counting a change still being saved, is what the
 * server checks: a second change made at once is not mistaken for someone else's.
 */
export function useReschedule(columnId: string | undefined) {
  const errors = useTranslations("TicketErrors");
  const [, startTransition] = useTransition();
  const [moves, addMove] = useOptimistic<Record<string, CellValue | null>, [string, CellValue | null]>(
    {},
    (now, [id, value]) => ({ ...now, [id]: value }),
  );
  const [refused, setRefused] = useState<{ number: number; message: string }>();

  const valueOf = (ticket: Ticket) => (ticket.id in moves ? (moves[ticket.id] ?? undefined) : ticket.values[columnId!]);

  /** `seen` is for a drag, which saw the value when it started, maybe before a save ended. */
  function reschedule(ticket: Ticket, type: string, next: DateValue, seen = valueOf(ticket)) {
    if (JSON.stringify(seen ?? noDate(type)) === JSON.stringify(next)) return;
    setRefused(undefined);
    startTransition(async () => {
      addMove([ticket.id, next === "" || (typeof next !== "string" && !next.start) ? null : next]);
      const result = await setValueAction(
        ticket.id,
        columnId!,
        next,
        (seen as DateValue | undefined) ?? noDate(type),
      ).catch(() => undefined);
      if (!result?.ok) {
        setRefused({ number: ticket.number, message: errors(result ? result.code : "UNAVAILABLE") });
      }
    });
  }

  return { valueOf, reschedule, refused };
}
