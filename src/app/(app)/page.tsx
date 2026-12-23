import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { requirePageActor } from "@/server/actor";
import { listMyCompanies } from "@/server/workspaces/service";

async function Home() {
  const actor = await requirePageActor();
  const companies = await listMyCompanies(actor);
  const t = await getTranslations("Home");
  const shell = await getTranslations("Shell");

  return (
    <>
      <h1 className="text-2xl font-semibold">{t("welcome", { name: actor.name })}</h1>
      <h2 className="text-lg font-medium">{t("yourCompanies")}</h2>
      {companies.length === 0 ? (
        <div className="flex flex-col items-start gap-2 text-sm text-muted-foreground">
          <p>{actor.role === "ADMIN" ? t("noCompanies") : t("noAccess")}</p>
          {actor.role === "ADMIN" && (
            <Link href="/admin/companies" className="text-foreground underline underline-offset-4">
              {t("createFirst")}
            </Link>
          )}
        </div>
      ) : (
        <ul className="flex max-w-xl flex-col divide-y rounded-lg border">
          {companies.map((company) => (
            <li key={company.id}>
              <Link href={`/w/${company.id}`} className="block p-3 break-words hover:bg-muted">
                {company.name}
                {company.archived && <span className="text-muted-foreground"> ({shell("archived")})</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default async function HomePage() {
  const t = await getTranslations("App");

  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">{t("loading")}</p>}>
      <Home />
    </Suspense>
  );
}
