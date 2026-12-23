import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { useTranslations } from "next-intl";
import { requirePageActor } from "@/server/actor";

async function Welcome() {
  const { name, role } = await requirePageActor();
  const t = await getTranslations("Home");
  const nav = await getTranslations("App");

  return (
    <>
      <h1 className="text-2xl font-semibold">{t("welcome", { name })}</h1>
      {/* The sidebar arrives in T10. */}
      {role === "ADMIN" && (
        <nav className="flex gap-4">
          <Link href="/admin/companies" className="underline underline-offset-4">
            {nav("companies")}
          </Link>
          <Link href="/admin/people" className="underline underline-offset-4">
            {nav("people")}
          </Link>
          <Link href="/admin/invitations" className="underline underline-offset-4">
            {nav("invitations")}
          </Link>
        </nav>
      )}
    </>
  );
}

export default function HomePage() {
  const t = useTranslations("App");

  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">{t("loading")}</p>}>
      <Welcome />
    </Suspense>
  );
}
