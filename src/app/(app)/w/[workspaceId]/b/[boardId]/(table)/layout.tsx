import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BoardUpdates } from "@/components/boards/board-updates";
import { NewTicketForm } from "@/components/tickets/new-ticket-form";
import { TicketGroups } from "@/components/tickets/ticket-groups";
import { noteOpened } from "@/server/activity/opened";
import { loadBoard } from "./load";

// The table stays in place while a ticket opens over it. A layout is not rendered again on
// navigation, so the pages under it check access themselves.
// No Suspense around the checks: nothing may be streamed before them, or a refusal would answer 200.
export default async function BoardLayout({ children, params }: LayoutProps<"/w/[workspaceId]/b/[boardId]">) {
  const { workspaceId, boardId } = await params;
  const { actor, company, table, stamp, canEdit, path } = await loadBoard(workspaceId, boardId);
  // Here and not in loadBoard: a ticket opened from the table does not open the board again.
  await noteOpened(actor, "board.viewed", {
    workspaceId: company.id,
    entityType: "board",
    entityId: table.board.id,
    path,
  });
  const t = await getTranslations("Board");
  const tickets = await getTranslations("Tickets");
  const settings = await getTranslations("Settings");
  const isStaff = actor.role !== "USER";

  return (
    <BoardUpdates key={table.board.id} boardId={table.board.id} stamp={stamp}>
      <Link href={`/w/${company.id}`} className="text-sm underline underline-offset-4">
        {t("back", { company: company.name })}
      </Link>
      <div className="flex flex-wrap items-baseline gap-4">
        <h1 className="text-2xl font-semibold break-words">{table.board.name}</h1>
        {actor.role === "ADMIN" && (
          <Link href={`${path}/settings`} className="text-sm underline underline-offset-4">
            {settings("link")}
          </Link>
        )}
      </div>
      {table.board.archived ? (
        <p className="text-sm text-muted-foreground">{t("readOnly")}</p>
      ) : (
        <NewTicketForm boardId={table.board.id} groups={isStaff ? table.groups : undefined} />
      )}
      {table.groups.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {tickets("emptyMine")}
        </p>
      ) : (
        <TicketGroups table={table} path={path} canEdit={canEdit} me={actor.id} />
      )}
      {children}
    </BoardUpdates>
  );
}
