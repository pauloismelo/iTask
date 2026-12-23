import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { requirePageActor } from "@/server/actor";

async function Account() {
  const { name, email } = await requirePageActor();
  const t = await getTranslations("Account");

  return (
    <div className="flex w-full max-w-sm flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-sm text-muted-foreground">{t("signedInAs", { name, email })}</p>
      <h2 className="text-lg font-medium">{t("changePassword")}</h2>
      <ChangePasswordForm />
    </div>
  );
}

export default function AccountPage() {
  const t = useTranslations("App");

  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">{t("loading")}</p>}>
      <Account />
    </Suspense>
  );
}
