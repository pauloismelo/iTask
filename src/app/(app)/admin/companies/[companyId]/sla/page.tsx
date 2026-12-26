import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Holidays, SlaForm } from "@/components/companies/sla-form";
import { requirePageAdmin } from "@/server/actor";
import { AccessDeniedError } from "@/server/errors";
import { getSlaSettings } from "@/server/sla/settings";

// No Suspense around the checks: nothing may be streamed before them, or a refusal would answer 200.
export default async function SlaPage({ params }: PageProps<"/admin/companies/[companyId]/sla">) {
  const actor = await requirePageAdmin();
  const { companyId } = await params;
  const sla = await getSlaSettings(actor, companyId).catch((error: unknown) => {
    if (error instanceof AccessDeniedError) notFound();
    throw error;
  });
  const t = await getTranslations("Sla");

  return (
    <>
      <Link href="/admin/companies" className="text-sm underline underline-offset-4">
        {t("back")}
      </Link>
      <h1 className="text-2xl font-semibold break-words">{t("title", { name: sla.company.name })}</h1>
      {sla.company.archived && <p className="text-sm text-muted-foreground">{t("archived")}</p>}
      <p className="text-sm text-muted-foreground">{t("timeZone", { zone: sla.company.timeZone })}</p>
      <SlaForm companyId={companyId} readOnly={sla.company.archived} sla={sla} />
      <Holidays companyId={companyId} readOnly={sla.company.archived} holidays={sla.holidays} />
    </>
  );
}
