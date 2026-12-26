import { Settings } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BoardUpdates } from "@/components/boards/board-updates";
import { NewTicketForm } from "@/components/tickets/new-ticket-form";
import { BoardViews } from "@/components/tickets/board-views";
import { PageHeader } from "@/components/shell/page-header";
import { buttonVariants } from "@/components/ui/button";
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
  const settings = await getTranslations("Settings");
  const isStaff = actor.role !== "USER";

  return (
    <BoardUpdates key={table.board.id} boardId={table.board.id} stamp={stamp}>
      <PageHeader
        title={table.board.name}
        back={{ href: `/w/${company.id}`, label: t("back", { company: company.name }) }}
        actions={
          actor.role === "ADMIN" && (
            <Link href={`${path}/settings`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              <Settings aria-hidden />
              {settings("link")}
            </Link>
          )
        }
      />
      {table.board.archived ? (
        <p className="text-sm text-muted-foreground">{t("readOnly")}</p>
      ) : (
        <NewTicketForm boardId={table.board.id} groups={isStaff ? table.groups : undefined} />
      )}
      <BoardViews table={table} path={path} canEdit={canEdit} admin={actor.role === "ADMIN"} me={actor.id} />
      {children}
    </BoardUpdates>
  );
}
