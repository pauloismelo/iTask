import { notFound } from "next/navigation";
import { TicketPanel } from "@/components/tickets/ticket-panel";
import { noteOpened } from "@/server/activity/opened";
import { listComments, listMentionable } from "@/server/tickets/comments";
import { getTicket } from "@/server/tickets/service";
import { loadBoard, refusedAsNotFound } from "../../load";

export default async function TicketPage({ params }: PageProps<"/w/[workspaceId]/b/[boardId]/t/[ticketId]">) {
  const { workspaceId, boardId, ticketId } = await params;
  const { actor, table, canEdit, path } = await loadBoard(workspaceId, boardId);
  const ticket = await getTicket(actor, ticketId).catch(refusedAsNotFound);
  // Subitems get their place in the panel of their ticket.
  if (ticket.boardId !== table.board.id || ticket.parentId) notFound();
  await noteOpened(actor, "ticket.viewed", {
    workspaceId: ticket.workspaceId,
    entityType: "ticket",
    entityId: ticket.id,
    path: `${path}/t/${ticket.id}`,
  });

  const comments = await listComments(actor, ticket.id).catch(refusedAsNotFound);
  const people = await listMentionable(actor, ticket.id).catch(refusedAsNotFound);
  const closed = table.statuses.find((s) => s.id === ticket.statusId)?.meaning === "CLOSED";
  // The service checks again: this only decides what is shown.
  const commenting = table.board.archived ? "archived" : actor.role !== "USER" ? "staff" : closed ? "closed" : "user";

  return (
    <TicketPanel
      table={table}
      ticket={ticket}
      comments={comments}
      commenting={commenting}
      people={people}
      viewer={{ id: actor.id, admin: actor.role === "ADMIN" }}
      path={path}
      canEdit={canEdit}
      canDelete={canEdit && actor.role === "ADMIN"}
    />
  );
}
