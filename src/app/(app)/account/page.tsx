import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { EmailSwitch } from "@/components/notifications/email-switch";
import { requirePageActor } from "@/server/actor";
import { getEmailSetting } from "@/server/notifications/settings";

async function Account() {
  const actor = await requirePageActor();
  const { name, email } = actor;
  const emails = await getEmailSetting(actor);
  const t = await getTranslations("Account");

  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
      <p className="text-sm text-muted-foreground">{t("signedInAs", { name, email })}</p>
      <h2 className="text-lg font-semibold">{t("notifications")}</h2>
      <EmailSwitch email={emails} />
      <h2 className="text-lg font-semibold">{t("changePassword")}</h2>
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
