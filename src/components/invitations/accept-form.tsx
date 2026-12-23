"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { acceptInvitationAction } from "@/app/(auth)/invite/[token]/actions";
import { AuthForm } from "@/components/auth/auth-form";
import { Field } from "@/components/auth/field";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/password";

export function AcceptForm({ token, email }: { token: string; email: string }) {
  const t = useTranslations("Invite");
  const errors = useTranslations("AuthErrors");
  const [invalid, setInvalid] = useState(false);

  if (invalid) {
    return (
      <p role="alert" className="text-sm">
        {t("invalid")}
      </p>
    );
  }

  return (
    <>
      <AuthForm
        submitLabel={t("submit")}
        pendingLabel={t("pending")}
        onSubmit={async (field) => {
          const input = { token, name: field("name"), password: field("password") };
          const result = await acceptInvitationAction(input).catch(() => undefined);
          if (!result) return errors("unavailable");
          if (result.ok) {
            // A full load: the session cookie is new.
            window.location.assign(result.data.signedIn ? "/" : "/sign-in");
            return;
          }
          if (result.code === "INVALID_INPUT") return t("invalidInput");
          setInvalid(true);
        }}
      >
        <Field name="email" type="email" autoComplete="username" label={t("email")} defaultValue={email} readOnly />
        <Field name="name" autoComplete="name" maxLength={100} label={t("name")} />
        <Field
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={PASSWORD_MIN}
          maxLength={PASSWORD_MAX}
          label={t("password")}
          hint={t("hint", { min: PASSWORD_MIN, max: PASSWORD_MAX })}
        />
      </AuthForm>
      <Link href="/privacy" target="_blank" className="text-sm underline underline-offset-4">
        {t("privacy")}
      </Link>
    </>
  );
}
