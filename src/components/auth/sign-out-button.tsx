"use client";

import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authRequest } from "@/lib/auth-request";

export function SignOutButton() {
  const t = useTranslations("App");
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setFailed(false);
    const result = await authRequest("/sign-out");
    // A full load on purpose: nothing from this session may stay in memory.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (result.ok) window.location.assign("/sign-in");
    else setFailed(true);
  }

  return (
    <div className="flex items-center gap-3">
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {t("signOutFailed")}
        </p>
      )}
      <Button variant="ghost" className="justify-start gap-2.5 px-2 font-normal" onClick={signOut}>
        <LogOut aria-hidden />
        {t("signOut")}
      </Button>
    </div>
  );
}
