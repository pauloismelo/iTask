import { useTranslations } from "next-intl";

export default function PrivacyPage() {
  const t = useTranslations("Privacy");

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="rounded-lg border border-destructive p-3 text-sm font-medium">{t("placeholder")}</p>
      <p>{t("body")}</p>
    </main>
  );
}
