"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { signInFailure } from "@/lib/auth-failure";
import { authRequest } from "@/lib/auth-request";
import { AuthForm } from "./auth-form";
import { Field } from "./field";

export function SignInForm({ returnPath }: { returnPath: string }) {
  const t = useTranslations("SignIn");
  const errors = useTranslations("AuthErrors");

  return (
    <>
      <AuthForm
        submitLabel={t("submit")}
        pendingLabel={t("pending")}
        onSubmit={async (field) => {
          const result = await authRequest("/sign-in/email", { email: field("email"), password: field("password") });
          if (!result.ok) return errors(signInFailure(result));
          // A full load, so nothing rendered before sign-in is reused.
          window.location.assign(returnPath);
        }}
      >
        <Field name="email" type="email" autoComplete="username" label={t("email")} />
        <Field name="password" type="password" autoComplete="current-password" label={t("password")} />
      </AuthForm>
      <Link href="/forgot-password" className="text-sm underline underline-offset-4">
        {t("forgot")}
      </Link>
    </>
  );
}
