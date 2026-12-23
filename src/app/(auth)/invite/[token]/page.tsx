import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { AcceptForm } from "@/components/invitations/accept-form";
import { findOpenInvitation } from "@/server/invitations/accept-invitation";

// The address holds the token: never pass it on to another site.
export const metadata: Metadata = { referrer: "no-referrer" };

async function Invitation({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const t = await getTranslations("Invite");
  const invitation = await findOpenInvitation(token);

  if (!invitation) {
    return (
      <>
        <p role="alert" className="text-sm">
          {t("invalid")}
        </p>
        <Link href="/sign-in" className="text-sm underline underline-offset-4">
          {t("signIn")}
        </Link>
      </>
    );
  }
  return <AcceptForm token={token} email={invitation.email} />;
}

export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const t = useTranslations("Invite");
  const common = useTranslations("App");

  return (
    <AuthCard title={t("title")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">{common("loading")}</p>}>
        <Invitation params={params} />
      </Suspense>
    </AuthCard>
  );
}
