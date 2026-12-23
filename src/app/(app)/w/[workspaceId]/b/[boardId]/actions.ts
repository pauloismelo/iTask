"use server";

import { asActor } from "@/server/actions";
import { createTicket } from "@/server/tickets/service";

type TicketInput = { title: string; description: string; priority: string; groupId?: string };

export async function createTicketAction(boardId: string, input: TicketInput) {
  return asActor((actor) => createTicket(actor, String(boardId), input));
}
