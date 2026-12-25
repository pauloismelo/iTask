"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { askActor, asActor } from "@/server/actions";
import { requireActor } from "@/server/actor";
import { addColumnFiles, removeColumnFile } from "@/server/files/column";
import { requestUpload } from "@/server/files/service";
import { deleteFile } from "@/server/files/trash";
import { createComment, deleteComment, updateComment } from "@/server/tickets/comments";
import { createTicket } from "@/server/tickets/service";
import { createSubitem } from "@/server/tickets/subitems";
import { deleteTicket } from "@/server/tickets/trash";
import { setValue } from "@/server/tickets/values";
import { assignTicket, moveTicket, takeTicket, updateTicket } from "@/server/tickets/work";

type TicketInput = { title: string; description: string; priority: string; groupId?: string; files: string[] };
type TicketChange = {
  title?: string;
  description?: string;
  priority?: string;
  statusId?: string;
  expected?: { title?: string; description?: string };
};

/**
 * Draws the screen again after someone else's change. The person did not ask for it, so it does not
 * keep them signed in; and as an action, it is not recorded as opening anything. It fails when the
 * session has ended, and the next check sends them to sign in.
 */
export async function reloadAction() {
  await requireActor({ keepExpiry: true });
  refresh();
}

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
  expected?: string | { start: string; end: string },
) {
  return asActor((actor) => setValue(actor, String(ticketId), String(columnId), value, expected));
}

export async function createCommentAction(ticketId: string, input: { body: string; internal: boolean; mentions: string[]; files: string[] }) {
  return asActor((actor) => createComment(actor, String(ticketId), input));
}

export async function updateCommentAction(commentId: string, input: { body: string; mentions: string[] }) {
  return asActor((actor) => updateComment(actor, String(commentId), input));
}

export async function deleteCommentAction(commentId: string) {
  return asActor((actor) => deleteComment(actor, String(commentId)));
}

export async function requestUploadAction(
  to: { boardId: string; ticketId?: string },
  file: { name: string; size: number },
) {
  return askActor((actor) => requestUpload(actor, to, file));
}

export async function addColumnFilesAction(ticketId: string, columnId: string, files: string[]) {
  return asActor((actor) => addColumnFiles(actor, String(ticketId), String(columnId), { files }));
}

export async function removeColumnFileAction(fileId: string) {
  return asActor((actor) => removeColumnFile(actor, String(fileId)));
}

export async function deleteFileAction(fileId: string) {
  return asActor((actor) => deleteFile(actor, String(fileId)));
}

export async function createSubitemAction(parentId: string, input: { title: string }) {
  return asActor((actor) => createSubitem(actor, String(parentId), input));
}

type From = { workspaceId: string; boardId: string; query: string };

/**
 * Deleting the ticket on screen goes to its board, keeping the search and filters. Refreshing
 * instead would ask for a ticket that is no longer there.
 */
export async function deleteTicketAction(ticketId: string, from?: From) {
  const result = await asActor((actor) => deleteTicket(actor, String(ticketId)));
  if (result.ok && from) {
    const query = new URLSearchParams(String(from.query)).toString();
    const path = `/w/${encodeURIComponent(from.workspaceId)}/b/${encodeURIComponent(from.boardId)}`;
    redirect(query ? `${path}?${query}` : path);
  }
  return result;
}
