"use server";

import { refresh } from "next/cache";
import { RECENT } from "@/lib/notifications";
import { NotSignedInError, requireActor } from "@/server/actor";
import { asActor, askActor } from "@/server/actions";
import { listRecent, markAllRead, markTicketRead } from "@/server/notifications/service";

export async function recentNotificationsAction() {
  return askActor(async (actor) => ({ ok: true as const, data: await listRecent(actor, RECENT) }));
}

export async function markAllReadAction() {
  return asActor((actor) => markAllRead(actor));
}

/**
 * Sent by an open ticket, also when others' changes reach it. So it does not push the session's
 * expiry forward: an open tab must not keep a person signed in.
 */
export async function markTicketReadAction(ticketId: string) {
  try {
    const result = await markTicketRead(await requireActor({ keepExpiry: true }), ticketId);
    refresh();
    return result;
  } catch (error) {
    if (error instanceof NotSignedInError) return { ok: false as const, code: "SIGNED_OUT" as const };
    throw error;
  }
}
