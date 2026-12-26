import { getFormatter, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { Suspense } from "react";
import { InvitationActions } from "@/components/invitations/invitation-actions";
import { InviteForm } from "@/components/invitations/invite-form";
import { requirePageAdmin } from "@/server/actor";
import type { Actor } from "@/server/db";
import { listInvitableCompanies, listInvitations } from "@/server/invitations/service";

async function Invitations({ actor }: { actor: Actor }) {
  const t = await getTranslations("Invitations");

  const [invitations, companies, format, roles, states, emails] = await Promise.all([
    listInvitations(actor),
    listInvitableCompanies(actor),
    getFormatter(),
    getTranslations("Roles"),
    getTranslations("InvitationState"),
    getTranslations("EmailStatus"),
  ]);

  return (
    <>
      <PageHeader title={t("title")} />
      <h2 className="text-lg font-semibold">{t("newTitle")}</h2>
      <InviteForm companies={companies} />
      <h2 className="mt-4 text-lg font-semibold">{t("listTitle")}</h2>
      {invitations.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="surface flex flex-col divide-y">
          {invitations.map((invitation) => (
            <li key={invitation.id} className="flex flex-col gap-2 p-3 md:flex-row md:justify-between">
              <div className="min-w-0 text-sm">
                <p className="font-medium break-all">{invitation.email}</p>
                <p className="text-muted-foreground">
                  {roles(invitation.role)} ·{" "}
                  {invitation.role === "ADMIN" ? t("allCompanies") : invitation.companies.join(", ")}
                </p>
                <p className="text-muted-foreground">
                  {states(invitation.state)} · {emails(invitation.emailStatus)}
                  {(invitation.state === "pending" || invitation.state === "expired") &&
                    ` · ${t("expires", {
                      date: format.dateTime(invitation.expiresAt, { dateStyle: "medium", timeStyle: "short" }),
                    })}`}
                </p>
              </div>
              {(invitation.state === "pending" || invitation.state === "expired") && (
                <InvitationActions id={invitation.id} email={invitation.email} />
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default async function InvitationsPage() {
  // Before anything is streamed, so a refusal still answers 403.
  const actor = await requirePageAdmin();
  const t = await getTranslations("App");

  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">{t("loading")}</p>}>
      <Invitations actor={actor} />
    </Suspense>
  );
}
