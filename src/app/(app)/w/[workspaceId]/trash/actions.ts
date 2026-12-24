"use server";

import { asActor } from "@/server/actions";
import { restoreBoard } from "@/server/boards/service";
import { restoreGroup } from "@/server/boards/settings";
import { restoreComment } from "@/server/tickets/comments";
import { restoreTicket } from "@/server/tickets/trash";

export async function restoreBoardAction(id: string) {
  return asActor((actor) => restoreBoard(actor, String(id)));
}

export async function restoreGroupAction(id: string) {
  return asActor((actor) => restoreGroup(actor, String(id)));
}

export async function restoreTicketAction(id: string) {
  return asActor((actor) => restoreTicket(actor, String(id)));
}

export async function restoreCommentAction(id: string) {
  return asActor((actor) => restoreComment(actor, String(id)));
}
