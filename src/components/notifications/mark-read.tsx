"use client";

import { useEffect } from "react";
import { markTicketReadAction } from "@/app/(app)/notifications/actions";

/**
 * Says that the ticket on screen was read. From the browser, because Next.js renders pages ahead
 * that nobody opens.
 */
export function MarkRead({ ticketId, unread }: { ticketId: string; unread: number }) {
  useEffect(() => {
    // Lost on failure: they stay unread until the ticket is opened again.
    if (unread > 0) void markTicketReadAction(ticketId).catch(() => {});
  }, [ticketId, unread]);
  return null;
}
