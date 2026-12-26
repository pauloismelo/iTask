"use client";

import { Pencil, UserCheck, UserX, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
import { deactivatePersonAction, reactivatePersonAction, updatePersonAction } from "@/app/(app)/admin/people/actions";
import { AuthForm } from "@/components/auth/auth-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

type Role = "USER" | "TECHNICAL" | "ADMIN";
type Person = {
  id: string;
  name: string;
  email: string;
  role: Role;
  deactivated: boolean;
  companyIds: string[];
  companyNames: string[];
};
type Props = { person: Person; companies: { id: string; name: string }[]; isSelf: boolean };

export function PersonRow({ person, companies, isSelf }: Props) {
  const t = useTranslations("People");
  const roles = useTranslations("Roles");
  const errors = useTranslations("PeopleErrors");
  const roleId = useId();
  const [editing, setEditing] = useState(false);
  const [role, setRole] = useState<Role>(person.role);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function setActive(active: boolean) {
    if (!active && !window.confirm(t("confirmDeactivate", { name: person.name }))) return;
    setError(undefined);
    startTransition(async () => {
      const action = active ? reactivatePersonAction : deactivatePersonAction;
      const result = await action(person.id).catch(() => undefined);
      if (!result) setError(errors("UNAVAILABLE"));
      else if (!result.ok) setError(errors(result.code));
    });
  }

  return (
    <li className="flex flex-col gap-3 p-3">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 text-sm">
          <p className="font-medium break-words">
            {person.name}
            {isSelf && ` (${t("you")})`}
          </p>
          <p className="break-all text-muted-foreground">{person.email}</p>
          <p className="text-muted-foreground">
            {roles(person.role)} · {person.role === "ADMIN" ? t("allCompanies") : person.companyNames.join(", ")}
            {person.deactivated && ` · ${t("deactivated")}`}
          </p>
        </div>
        {!isSelf && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              aria-expanded={editing}
              onClick={() => {
                setRole(person.role);
                setEditing(!editing);
              }}
            >
              {editing ? <X aria-hidden /> : <Pencil aria-hidden />}
              {editing ? t("cancel") : t("edit")}
            </Button>
            <Button
              variant={person.deactivated ? "outline" : "destructive"}
              size="sm"
              disabled={pending}
              onClick={() => setActive(person.deactivated)}
            >
              {person.deactivated ? <UserCheck aria-hidden /> : <UserX aria-hidden />}
              {person.deactivated ? t("reactivate") : t("deactivate")}
            </Button>
          </div>
        )}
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
            onSubmit={async (_, form) => {
              const workspaceIds = new FormData(form).getAll("workspaceIds").map(String);
              const result = await updatePersonAction(person.id, { role, workspaceIds }).catch(() => undefined);
              if (!result) return errors("UNAVAILABLE");
              if (!result.ok) return errors(result.code);
              setEditing(false);
            }}
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor={roleId}>{t("role")}</Label>
              <select
                id={roleId}
                value={role}
                onChange={(event) => setRole(event.target.value as Role)}
                className="control h-9"
              >
                {(["USER", "TECHNICAL", "ADMIN"] as const).map((value) => (
                  <option key={value} value={value}>
                    {roles(value)}
                  </option>
                ))}
              </select>
              <p className="text-sm text-muted-foreground">{t("roleHint")}</p>
            </div>
            {role !== "ADMIN" && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-sm font-medium">{t("companies")}</legend>
                {companies.length === 0 && <p className="text-sm text-muted-foreground">{t("noCompanies")}</p>}
                {companies.map((company) => (
                  <label key={company.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="workspaceIds"
                      value={company.id}
                      defaultChecked={person.companyIds.includes(company.id)}
                    />
                    {company.name}
                  </label>
                ))}
              </fieldset>
            )}
          </AuthForm>
        </div>
      )}
    </li>
  );
}
