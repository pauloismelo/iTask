import { useTranslations } from "next-intl";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { SignInForm } from "@/components/auth/sign-in-form";
import { safeReturnPath } from "@/lib/return-path";

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const t = useTranslations("SignIn");
  const common = useTranslations("App");

  return (
    <AuthCard title={t("title")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">{common("loading")}</p>}>
        {searchParams.then(({ next }) => (
          <SignInForm returnPath={safeReturnPath(next)} />
        ))}
      </Suspense>
    </AuthCard>
  );
}
