import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { Suspense } from "react";
import { CompanyRow } from "@/components/companies/company-row";
import { CreateCompanyForm } from "@/components/companies/create-company-form";
import { requirePageAdmin } from "@/server/actor";
import type { Actor } from "@/server/db";
import { listCompanies } from "@/server/workspaces/service";

async function Companies({ actor }: { actor: Actor }) {
  const t = await getTranslations("Companies");

  const companies = await listCompanies(actor);
  const timeZones = ["UTC", ...Intl.supportedValuesOf("timeZone").filter((zone) => zone !== "UTC")];

  return (
    <>
      <PageHeader title={t("title")} />
      <h2 className="text-lg font-semibold">{t("newTitle")}</h2>
      <CreateCompanyForm timeZones={timeZones} />
      <h2 className="mt-4 text-lg font-semibold">{t("listTitle")}</h2>
      {companies.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="surface flex flex-col divide-y">
          {companies.map((company) => (
            <CompanyRow key={company.id} company={company} timeZones={timeZones} />
          ))}
        </ul>
      )}
    </>
  );
}

export default async function CompaniesPage() {
  // Before anything is streamed, so a refusal still answers 403.
  const actor = await requirePageAdmin();
  const t = await getTranslations("App");

  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">{t("loading")}</p>}>
      <Companies actor={actor} />
    </Suspense>
  );
}
