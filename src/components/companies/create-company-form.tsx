"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { createCompanyAction } from "@/app/(app)/admin/companies/actions";
import { AuthForm } from "@/components/auth/auth-form";
import { CompanyFields } from "./company-fields";

export function CreateCompanyForm({ timeZones }: { timeZones: string[] }) {
  const t = useTranslations("Companies");
  const errors = useTranslations("CompanyErrors");
  const [created, setCreated] = useState(false);

  return (
    <div className="flex max-w-sm flex-col gap-3">
      <AuthForm
        submitLabel={t("create")}
        pendingLabel={t("saving")}
        onSubmit={async (field, form) => {
          setCreated(false);
          const input = { name: field("name"), timeZone: field("timeZone") };
          const result = await createCompanyAction(input).catch(() => undefined);
          if (!result) return errors("UNAVAILABLE");
          if (!result.ok) return errors(result.code);
          form.reset();
          setCreated(true);
        }}
      >
        <CompanyFields timeZones={timeZones} />
      </AuthForm>
      {created && (
        <p role="status" className="text-sm">
          {t("created")}
        </p>
      )}
    </div>
  );
}
