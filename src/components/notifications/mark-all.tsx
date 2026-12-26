"use client";

import { CheckCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { markAllReadAction } from "@/app/(app)/notifications/actions";
import { Button } from "@/components/ui/button";
import { UNREAD_CHANGED } from "@/lib/unread-watch";

export function MarkAll() {
  const t = useTranslations("Notifications");
  const [busy, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      className="self-start"
      disabled={busy}
      onClick={() =>
        startTransition(async () => {
          await markAllReadAction();
          document.dispatchEvent(new Event(UNREAD_CHANGED));
        })
      }
    >
      <CheckCheck aria-hidden />
      {t("markAll")}
    </Button>
  );
}
