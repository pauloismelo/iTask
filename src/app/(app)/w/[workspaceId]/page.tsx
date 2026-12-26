import { Trash2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { BoardList } from "@/components/boards/board-list";
import { CreateForms } from "@/components/boards/create-forms";
import { PageHeader } from "@/components/shell/page-header";
import { buttonVariants } from "@/components/ui/button";
import { requirePageActor } from "@/server/actor";
import { listBoards } from "@/server/boards/service";
import { AccessDeniedError } from "@/server/errors";
import { getCompany } from "@/server/workspaces/service";

// No Suspense around the check: nothing may be streamed before it, or a refusal would answer 200.
export default async function CompanyPage({ params }: PageProps<"/w/[workspaceId]">) {
  const actor = await requirePageActor();
  const { workspaceId } = await params;
  const company = await getCompany(actor, workspaceId).catch((error: unknown) => {
    if (error instanceof AccessDeniedError) notFound();
    throw error;
  });
  const t = await getTranslations("Company");
  const { folders, boards } = await listBoards(actor, company.id);
  // The services check again: this only decides what is shown.
  const canManage = actor.role === "ADMIN" && !company.archived;

  return (
    <>
      <PageHeader
        title={company.name}
        description={company.archived && t("archived")}
        actions={
          actor.role === "ADMIN" && (
            <Link href={`/w/${company.id}/trash`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              <Trash2 aria-hidden />
              {t("trash")}
            </Link>
          )
        }
      />
      <BoardList
        workspaceId={company.id}
        folders={folders}
        boards={boards}
        isAdmin={actor.role === "ADMIN"}
        canManage={canManage}
      />
      {canManage && <CreateForms workspaceId={company.id} folders={folders} />}
    </>
  );
}
