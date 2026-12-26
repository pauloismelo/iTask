"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { markAllReadAction } from "@/app/(app)/notifications/actions";
import { Button } from "@/components/ui/button";

export function MarkAll() {
  const t = useTranslations("Notifications");
  const [busy, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      className="self-start"
      disabled={busy}
      onClick={() => startTransition(async () => void (await markAllReadAction()))}
    >
      {t("markAll")}
    </Button>
  );
}
