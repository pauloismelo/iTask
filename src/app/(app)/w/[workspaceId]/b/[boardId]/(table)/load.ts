import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { requirePageActor } from "@/server/actor";
import { boardStamp } from "@/server/boards/changes";
import { AccessDeniedError } from "@/server/errors";
import { listTickets } from "@/server/tickets/service";
import { getCompany } from "@/server/workspaces/service";

export const refusedAsNotFound = (error: unknown): never => {
  if (error instanceof AccessDeniedError) notFound();
  throw error;
};

/** The board as this person sees it. The table and the ticket panel share one lookup per request. */
export const loadBoard = cache(async (workspaceId: string, boardId: string) => {
  const actor = await requirePageActor();
  const company = await getCompany(actor, workspaceId).catch(refusedAsNotFound);
  // Taken before reading, so a change made meanwhile is noticed by the next check.
  const stamp = await boardStamp(actor, boardId);
  const table = await listTickets(actor, company.id, boardId).catch(refusedAsNotFound);
  // The services check again: this only decides what is shown.
  const canEdit = actor.role !== "USER" && !table.board.archived;
  // No stamp means no board, which listTickets has already refused.
  return { actor, company, table, stamp: stamp!, canEdit, path: `/w/${company.id}/b/${table.board.id}` };
});
