import { notFound } from "next/navigation";
import { MarkRead } from "@/components/notifications/mark-read";
import { SubitemPanel } from "@/components/tickets/subitem-panel";
import { TicketPanel } from "@/components/tickets/ticket-panel";
import { noteOpened } from "@/server/activity/opened";
import { listFiles } from "@/server/files/service";
import { countUnreadOn } from "@/server/notifications/service";
import { listComments, listMentionable } from "@/server/tickets/comments";
import { getTicket } from "@/server/tickets/service";
import { loadBoard, refusedAsNotFound } from "../../load";

export default async function TicketPage({ params }: PageProps<"/w/[workspaceId]/b/[boardId]/t/[ticketId]">) {
  const { workspaceId, boardId, ticketId } = await params;
  const { actor, table, canEdit, path } = await loadBoard(workspaceId, boardId);
  const ticket = await getTicket(actor, ticketId).catch(refusedAsNotFound);
  if (ticket.boardId !== table.board.id) notFound();
  const parent = ticket.parentId ? await getTicket(actor, ticket.parentId).catch(refusedAsNotFound) : null;
  await noteOpened(actor, "ticket.viewed", {
    workspaceId: ticket.workspaceId,
    entityType: "ticket",
    entityId: ticket.id,
    path: `${path}/t/${ticket.id}`,
  });

  const unread = await countUnreadOn(actor, ticket.id);
  const comments = await listComments(actor, ticket.id).catch(refusedAsNotFound);
  const files = await listFiles(actor, ticket.id).catch(refusedAsNotFound);
  const people = await listMentionable(actor, ticket.id).catch(refusedAsNotFound);
  // A subitem of a Closed ticket is closed to a User too.
  const closed = [ticket, parent].some(
    (item) => item && table.statuses.find((s) => s.id === item.statusId)?.meaning === "CLOSED",
  );
  // The service checks again: this only decides what is shown.
  const commenting = table.board.archived ? "archived" : actor.role !== "USER" ? "staff" : closed ? "closed" : "user";

  const shown = {
    table,
    comments,
    files,
    commenting,
    people,
    path,
    canEdit,
    viewer: { id: actor.id, admin: actor.role === "ADMIN" },
    canDelete: canEdit && actor.role === "ADMIN",
  } as const;
  // Keyed, so what was typed in one panel does not follow to the next.
  return (
    <>
      <MarkRead ticketId={ticket.id} unread={unread} />
      {parent ? (
        <SubitemPanel key={ticket.id} {...shown} subitem={ticket} parent={parent} />
      ) : (
        <TicketPanel key={ticket.id} {...shown} ticket={ticket} />
      )}
    </>
  );
}
