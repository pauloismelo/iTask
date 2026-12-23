"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { createInvitationAction, resendInvitationAction } from "@/app/(app)/admin/invitations/actions";
import { AuthForm } from "@/components/auth/auth-form";
import { Field } from "@/components/auth/field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

export function InviteForm({ companies }: { companies: { id: string; name: string }[] }) {
  const t = useTranslations("Invitations");
  const roles = useTranslations("Roles");
  const errors = useTranslations("InvitationErrors");
  const roleId = useId();
  const [role, setRole] = useState(companies.length ? "USER" : "ADMIN");
  const [notice, setNotice] = useState<string>();
  const [pendingId, setPendingId] = useState<string>();

  const delivery = (status: string) => (status === "SENT" ? t("sent") : t("savedNotSent"));

  async function resendPending(id: string) {
    const result = await resendInvitationAction(id).catch(() => undefined);
    setPendingId(undefined);
    if (!result) setNotice(errors("UNAVAILABLE"));
    else setNotice(result.ok ? delivery(result.data.emailStatus) : errors(result.code));
  }

  return (
    <div className="flex max-w-sm flex-col gap-3">
      <AuthForm
        submitLabel={t("submit")}
        pendingLabel={t("pending")}
        onSubmit={async (field, form) => {
          setNotice(undefined);
          setPendingId(undefined);
          const workspaceIds = new FormData(form).getAll("workspaceIds").map(String);
          const input = { email: field("email"), role, workspaceIds };
          const result = await createInvitationAction(input).catch(() => undefined);
          if (!result) return errors("UNAVAILABLE");
          if (!result.ok) {
            if (result.code === "PENDING_EXISTS" && "invitationId" in result) setPendingId(result.invitationId);
            return errors(result.code);
          }
          form.reset();
          setNotice(delivery(result.data.emailStatus));
        }}
      >
        <Field name="email" type="email" autoComplete="off" label={t("email")} />
        <div className="flex flex-col gap-2">
          <Label htmlFor={roleId}>{t("role")}</Label>
          <select
            id={roleId}
            value={role}
            onChange={(event) => setRole(event.target.value)}
            className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
          >
            {(["USER", "TECHNICAL", "ADMIN"] as const).map((value) => (
              <option key={value} value={value}>
                {roles(value)}
              </option>
            ))}
          </select>
        </div>
        {role !== "ADMIN" && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">{t("companies")}</legend>
            {companies.length === 0 && <p className="text-sm text-muted-foreground">{t("noCompanies")}</p>}
            {companies.map((company) => (
              <label key={company.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="workspaceIds" value={company.id} />
                {company.name}
              </label>
            ))}
          </fieldset>
        )}
      </AuthForm>
      {pendingId && (
        <Button variant="outline" onClick={() => resendPending(pendingId)}>
          {t("resendPending")}
        </Button>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
    </div>
  );
}
