import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SettingsLists } from "@/components/boards/settings-lists";
import { requirePageAdmin } from "@/server/actor";
import { getBoardSettings } from "@/server/boards/settings";
import { AccessDeniedError } from "@/server/errors";
import { getCompany } from "@/server/workspaces/service";

const refusedAsNotFound = (error: unknown): never => {
  if (error instanceof AccessDeniedError) notFound();
  throw error;
};

// No Suspense around the checks: nothing may be streamed before them, or a refusal would answer 200.
export default async function BoardSettingsPage({ params }: PageProps<"/w/[workspaceId]/b/[boardId]/settings">) {
  const actor = await requirePageAdmin();
  const { workspaceId, boardId } = await params;
  const company = await getCompany(actor, workspaceId).catch(refusedAsNotFound);
  const { board, columns, groups, statuses } = await getBoardSettings(actor, company.id, boardId).catch(
    refusedAsNotFound,
  );
  const t = await getTranslations("Settings");

  return (
    <>
      <Link href={`/w/${company.id}`} className="text-sm underline underline-offset-4">
        {t("back", { company: company.name })}
      </Link>
      <h1 className="text-2xl font-semibold break-words">{t("title", { board: board.name })}</h1>
      {company.archived && <p className="text-sm text-muted-foreground">{t("readOnly")}</p>}
      <SettingsLists
        boardId={board.id}
        groups={groups}
        statuses={statuses}
        columns={columns}
        canManage={!company.archived}
      />
    </>
  );
}
