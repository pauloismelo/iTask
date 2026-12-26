"use client";

import { useEffect } from "react";
import { markTicketReadAction } from "@/app/(app)/notifications/actions";
import { UNREAD_CHANGED } from "@/lib/unread-watch";

/**
 * Says that the ticket on screen was read. From the browser, because Next.js renders pages ahead
 * that nobody opens.
 */
export function MarkRead({ ticketId, unread }: { ticketId: string; unread: number }) {
  useEffect(() => {
    // Lost on failure: they stay unread until the ticket is opened again.
    if (unread === 0) return;
    void markTicketReadAction(ticketId)
      .then(() => document.dispatchEvent(new Event(UNREAD_CHANGED)))
      .catch(() => {});
  }, [ticketId, unread]);
  return null;
}
