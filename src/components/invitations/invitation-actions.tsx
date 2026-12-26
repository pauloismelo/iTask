"use client";

import { Ban, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { resendInvitationAction, revokeInvitationAction } from "@/app/(app)/admin/invitations/actions";
import { Button } from "@/components/ui/button";

export function InvitationActions({ id, email }: { id: string; email: string }) {
  const t = useTranslations("Invitations");
  const errors = useTranslations("InvitationErrors");
  const [message, setMessage] = useState<string>();
  const [pending, startTransition] = useTransition();

  function run(action: typeof resendInvitationAction | typeof revokeInvitationAction) {
    setMessage(undefined);
    startTransition(async () => {
      const result = await action(id).catch(() => undefined);
      if (!result) setMessage(errors("UNAVAILABLE"));
      else if (!result.ok) setMessage(errors(result.code));
      else if ("emailStatus" in result.data) {
        setMessage(result.data.emailStatus === "SENT" ? t("sent") : t("savedNotSent"));
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" disabled={pending} onClick={() => run(resendInvitationAction)}>
        <Send aria-hidden />
        {t("resend")}
      </Button>
      <Button
        variant="destructive"
        size="sm"
        disabled={pending}
        onClick={() => window.confirm(t("confirmRevoke", { email })) && run(revokeInvitationAction)}
      >
        <Ban aria-hidden />
        {t("revoke")}
      </Button>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </div>
  );
}
