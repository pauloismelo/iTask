import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { NewTicketForm } from "@/components/tickets/new-ticket-form";
import { TicketGroups } from "@/components/tickets/ticket-groups";
import { requirePageActor } from "@/server/actor";
import { AccessDeniedError } from "@/server/errors";
import { listTickets } from "@/server/tickets/service";
import { getCompany } from "@/server/workspaces/service";

const refusedAsNotFound = (error: unknown): never => {
  if (error instanceof AccessDeniedError) notFound();
  throw error;
};

// No Suspense around the checks: nothing may be streamed before them, or a refusal would answer 200.
export default async function BoardPage({ params }: PageProps<"/w/[workspaceId]/b/[boardId]">) {
  const actor = await requirePageActor();
  const { workspaceId, boardId } = await params;
  const company = await getCompany(actor, workspaceId).catch(refusedAsNotFound);
  const table = await listTickets(actor, company.id, boardId).catch(refusedAsNotFound);
  const t = await getTranslations("Board");
  const tickets = await getTranslations("Tickets");
  const settings = await getTranslations("Settings");
  // The services check again: this only decides what is shown.
  const isStaff = actor.role !== "USER";

  return (
    <>
      <Link href={`/w/${company.id}`} className="text-sm underline underline-offset-4">
        {t("back", { company: company.name })}
      </Link>
      <div className="flex flex-wrap items-baseline gap-4">
        <h1 className="text-2xl font-semibold break-words">{table.board.name}</h1>
        {actor.role === "ADMIN" && (
          <Link href={`/w/${company.id}/b/${table.board.id}/settings`} className="text-sm underline underline-offset-4">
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
        <TicketGroups table={table} />
      )}
    </>
  );
}
