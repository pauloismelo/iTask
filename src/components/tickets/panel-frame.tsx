"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** The ticket over its board. The address is the ticket's, so closing goes back to the board's. */
export function PanelFrame({ back, title, children }: { back: string; title: string; children: ReactNode }) {
  const t = useTranslations("Tickets");
  const router = useRouter();
  // The board's search and filters ride along while a ticket is open.
  const query = useSearchParams().toString();

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => !open && router.push(query ? `${back}?${query}` : back, { scroll: false })}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 bg-black/30" />
        <Dialog.Popup className="fixed inset-y-0 right-0 flex w-full max-w-lg flex-col gap-5 overflow-y-auto border-l bg-background p-5 text-sm shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <Dialog.Title className="min-w-0 text-lg font-semibold break-words">{title}</Dialog.Title>
            <Dialog.Close render={<Button variant="outline" size="sm" />}>{t("close")}</Dialog.Close>
          </div>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
