"use client";

import { Archive, ArchiveRestore, Pencil, Timer, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { setCompanyArchivedAction, updateCompanyAction } from "@/app/(app)/admin/companies/actions";
import { AuthForm } from "@/components/auth/auth-form";
import { Button } from "@/components/ui/button";
import { CompanyFields } from "./company-fields";

type Company = { id: string; name: string; timeZone: string; archived: boolean };

export function CompanyRow({ company, timeZones }: { company: Company; timeZones: string[] }) {
  const t = useTranslations("Companies");
  const errors = useTranslations("CompanyErrors");
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function setArchived(archived: boolean) {
    if (archived && !window.confirm(t("confirmArchive", { name: company.name }))) return;
    setError(undefined);
    startTransition(async () => {
      const result = await setCompanyArchivedAction(company.id, archived).catch(() => undefined);
      if (!result) setError(errors("UNAVAILABLE"));
      else if (!result.ok) setError(errors(result.code));
    });
  }

  return (
    <li className="flex flex-col gap-3 p-3">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 text-sm">
          <p className="font-medium break-words">{company.name}</p>
          <p className="text-muted-foreground">
            {company.timeZone}
            {company.archived && ` · ${t("archived")}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/companies/${company.id}/sla`}
            aria-label={t("slaOf", { name: company.name })}
            className="link inline-flex items-center gap-1 text-sm"
          >
            <Timer aria-hidden className="size-4" />
            {t("sla")}
          </Link>
          <Button variant="outline" size="sm" aria-expanded={editing} onClick={() => setEditing(!editing)}>
            {editing ? <X aria-hidden /> : <Pencil aria-hidden />}
            {editing ? t("cancel") : t("edit")}
          </Button>
          <Button variant="outline" size="sm" disabled={pending} onClick={() => setArchived(!company.archived)}>
            {company.archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
            {company.archived ? t("restore") : t("archive")}
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {editing && (
        <div className="max-w-sm">
          <AuthForm
            submitLabel={t("save")}
            pendingLabel={t("saving")}
            onSubmit={async (field) => {
              const input = { name: field("name"), timeZone: field("timeZone") };
              const result = await updateCompanyAction(company.id, input).catch(() => undefined);
              if (!result) return errors("UNAVAILABLE");
              if (!result.ok) return errors(result.code);
              setEditing(false);
            }}
          >
            <CompanyFields timeZones={timeZones} name={company.name} timeZone={company.timeZone} />
          </AuthForm>
        </div>
      )}
    </li>
  );
}
