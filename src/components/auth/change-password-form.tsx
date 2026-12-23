"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { passwordFailure } from "@/lib/auth-failure";
import { authRequest } from "@/lib/auth-request";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/password";
import { AuthForm } from "./auth-form";
import { Field } from "./field";

export function ChangePasswordForm() {
  const t = useTranslations("Account");
  const errors = useTranslations("AuthErrors");
  const [changed, setChanged] = useState(false);

  return (
    <>
      <AuthForm
        submitLabel={t("submit")}
        pendingLabel={t("pending")}
        onSubmit={async (field, form) => {
          setChanged(false);
          const result = await authRequest("/change-password", {
            currentPassword: field("currentPassword"),
            newPassword: field("newPassword"),
            revokeOtherSessions: true,
          });
          if (!result.ok) return errors(passwordFailure(result));
          form.reset();
          setChanged(true);
        }}
      >
        <Field name="currentPassword" type="password" autoComplete="current-password" label={t("currentPassword")} />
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
      {changed && (
        <p role="status" className="text-sm">
          {t("changed")}
        </p>
      )}
    </>
  );
}
