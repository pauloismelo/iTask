"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { passwordFailure } from "@/lib/auth-failure";
import { authRequest } from "@/lib/auth-request";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/password";
import { AuthForm } from "./auth-form";
import { Field } from "./field";

export function ResetPasswordForm({ token }: { token?: string }) {
  const t = useTranslations("ResetPassword");
  const errors = useTranslations("AuthErrors");
  const [done, setDone] = useState(false);

  if (done || !token) {
    return (
      <>
        <p role={done ? "status" : "alert"} className="text-sm">
          {done ? t("done") : errors("invalidLink")}
        </p>
        <Link href={done ? "/sign-in" : "/forgot-password"} className="text-sm underline underline-offset-4">
          {done ? t("signIn") : t("requestNew")}
        </Link>
      </>
    );
  }

  return (
    <AuthForm
      submitLabel={t("submit")}
      pendingLabel={t("pending")}
      onSubmit={async (field) => {
        const result = await authRequest("/reset-password", { token, newPassword: field("newPassword") });
        if (!result.ok) return errors(passwordFailure(result));
        setDone(true);
      }}
    >
      <Field
        name="newPassword"
        type="password"
        autoComplete="new-password"
        minLength={PASSWORD_MIN}
        maxLength={PASSWORD_MAX}
        label={t("newPassword")}
        hint={t("hint", { min: PASSWORD_MIN, max: PASSWORD_MAX })}
      />
    </AuthForm>
  );
}
