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
      <h1 className="text-2xl font-bold tracking-tight">{t("welcome", { name: actor.name })}</h1>
      <h2 className="text-lg font-semibold">{t("yourCompanies")}</h2>
      {companies.length === 0 ? (
        <div className="flex flex-col items-start gap-2 text-sm text-muted-foreground">
          <p>{actor.role === "ADMIN" ? t("noCompanies") : t("noAccess")}</p>
          {actor.role === "ADMIN" && (
            <Link href="/admin/companies" className="link">
              {t("createFirst")}
            </Link>
          )}
        </div>
      ) : (
        <ul className="grid max-w-4xl gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {companies.map((company) => (
            <li key={company.id}>
              <Link
                href={`/w/${company.id}`}
                className="surface flex h-full items-center gap-3 p-4 font-semibold transition-shadow hover:border-ring hover:shadow-md"
              >
                <span
                  aria-hidden
                  className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-lg font-bold text-primary-foreground"
                >
                  {company.name.charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 break-words">
                  {company.name}
                  {company.archived && <span className="text-muted-foreground"> ({shell("archived")})</span>}
                </span>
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
