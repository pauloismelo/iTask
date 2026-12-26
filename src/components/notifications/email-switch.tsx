"use client";

import { useTranslations } from "next-intl";
import { useOptimistic, useState, useTransition } from "react";
import { setEmailSettingAction } from "@/app/(app)/account/actions";

/** Saved as it is ticked. */
export function EmailSwitch({ email }: { email: boolean }) {
  const t = useTranslations("Account");
  const [busy, startTransition] = useTransition();
  const [on, setOn] = useOptimistic(email);
  const [failed, setFailed] = useState(false);

  function change(next: boolean) {
    setFailed(false);
    startTransition(async () => {
      setOn(next);
      const result = await setEmailSettingAction({ email: next }).catch(() => undefined);
      if (!result?.ok) setFailed(true);
    });
  }

  return (
    <div className="flex flex-col gap-1 text-sm">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={on} aria-busy={busy} onChange={(event) => change(event.target.checked)} />
        {t("emailMe")}
      </label>
      <p className="text-muted-foreground">{t("emailHelp")}</p>
      {failed && (
        <p role="alert" className="text-destructive">
          {t("emailFailed")}
        </p>
      )}
    </div>
  );
}
