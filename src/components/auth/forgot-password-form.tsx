"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { authRequest } from "@/lib/auth-request";
import { AuthForm } from "./auth-form";
import { Field } from "./field";

export function ForgotPasswordForm() {
  const t = useTranslations("ForgotPassword");
  const errors = useTranslations("AuthErrors");
  const [sent, setSent] = useState(false);

  return (
    <>
      {sent ? (
        <p role="status" className="text-sm">
          {t("confirmation")}
        </p>
      ) : (
        <AuthForm
          submitLabel={t("submit")}
          pendingLabel={t("pending")}
          onSubmit={async (field) => {
            const body = { email: field("email"), redirectTo: "/reset-password" };
            const result = await authRequest("/request-password-reset", body);
            if (result.ok) setSent(true);
            else return errors(result.status === 429 ? "tooManyAttempts" : "unavailable");
          }}
        >
          <Field name="email" type="email" autoComplete="username" label={t("email")} />
        </AuthForm>
      )}
      <Link href="/sign-in" className="text-sm underline underline-offset-4">
        {t("back")}
      </Link>
    </>
  );
}
