"use server";

import { asActor } from "@/server/actions";
import { createTicket } from "@/server/tickets/service";
import { createSubitem } from "@/server/tickets/subitems";
import { setValue } from "@/server/tickets/values";
import { assignTicket, moveTicket, takeTicket, updateTicket } from "@/server/tickets/work";

type TicketInput = { title: string; description: string; priority: string; groupId?: string };
type TicketChange = { title?: string; description?: string; priority?: string; statusId?: string };

export async function createTicketAction(boardId: string, input: TicketInput) {
  return asActor((actor) => createTicket(actor, String(boardId), input));
}

export async function updateTicketAction(ticketId: string, change: TicketChange) {
  return asActor((actor) => updateTicket(actor, String(ticketId), change));
}

export async function moveTicketAction(ticketId: string, groupId: string) {
  return asActor((actor) => moveTicket(actor, String(ticketId), groupId));
}

export async function takeTicketAction(ticketId: string) {
  return asActor((actor) => takeTicket(actor, String(ticketId)));
}

export async function assignTicketAction(ticketId: string, assigneeId: string | null) {
  return asActor((actor) => assignTicket(actor, String(ticketId), assigneeId));
}

export async function setValueAction(
  ticketId: string,
  columnId: string,
  value: string | { start: string; end: string },
) {
  return asActor((actor) => setValue(actor, String(ticketId), String(columnId), value));
}

export async function createSubitemAction(parentId: string, input: { title: string }) {
  return asActor((actor) => createSubitem(actor, String(parentId), input));
}
