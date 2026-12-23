import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { useTranslations } from "next-intl";
import { requirePageActor } from "@/server/actor";

async function Welcome() {
  const { name } = await requirePageActor();
  const t = await getTranslations("Home");

  return <h1 className="text-2xl font-semibold">{t("welcome", { name })}</h1>;
}

export default function HomePage() {
  const t = useTranslations("App");

  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">{t("loading")}</p>}>
      <Welcome />
    </Suspense>
  );
}
