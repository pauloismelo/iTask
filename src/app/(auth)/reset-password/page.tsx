import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

// The address holds the reset token: never pass it on to another site.
export const metadata: Metadata = { referrer: "no-referrer" };

export default function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const t = useTranslations("ResetPassword");
  const common = useTranslations("App");

  return (
    <AuthCard title={t("title")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">{common("loading")}</p>}>
        {searchParams.then(({ token }) => (
          <ResetPasswordForm token={typeof token === "string" ? token : undefined} />
        ))}
      </Suspense>
    </AuthCard>
  );
}
