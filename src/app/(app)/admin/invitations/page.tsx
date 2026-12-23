import { useTranslations } from "next-intl";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { InvitationActions } from "@/components/invitations/invitation-actions";
import { InviteForm } from "@/components/invitations/invite-form";
import { requireAdmin, requirePageActor } from "@/server/actor";
import { AccessDeniedError } from "@/server/errors";
import { listInvitableCompanies, listInvitations } from "@/server/invitations/service";

async function Invitations() {
  await requirePageActor();
  const actor = await requireAdmin().catch((error: unknown) => {
    if (error instanceof AccessDeniedError) return null;
    throw error;
  });
  const t = await getTranslations("Invitations");
  if (!actor) {
    const common = await getTranslations("App");
    return <p role="alert">{common("forbidden")}</p>;
  }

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
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <h2 className="text-lg font-medium">{t("newTitle")}</h2>
      <InviteForm companies={companies} />
      <h2 className="mt-4 text-lg font-medium">{t("listTitle")}</h2>
      {invitations.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border">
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

export default function InvitationsPage() {
  const t = useTranslations("App");

  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">{t("loading")}</p>}>
      <Invitations />
    </Suspense>
  );
}
