import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requirePageActor } from "@/server/actor";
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

  return (
    <>
      <h1 className="text-2xl font-semibold break-words">{company.name}</h1>
      {company.archived && <p className="text-sm text-muted-foreground">{t("archived")}</p>}
      <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
    </>
  );
}
