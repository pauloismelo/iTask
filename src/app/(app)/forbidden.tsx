import Link from "next/link";
import { useTranslations } from "next-intl";

export default function Forbidden() {
  const t = useTranslations("Forbidden");

  return (
    <div className="flex flex-col items-start gap-3">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <Link href="/" className="text-sm underline underline-offset-4">
        {t("home")}
      </Link>
    </div>
  );
}
