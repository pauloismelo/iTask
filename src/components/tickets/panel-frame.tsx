"use client";

import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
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
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/40 transition-opacity data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed inset-y-0 right-0 z-50 flex w-full max-w-2xl flex-col gap-5 overflow-y-auto border-l bg-background px-5 pb-6 text-sm shadow-2xl transition-transform duration-200 data-starting-style:translate-x-8">
          <div className="sticky top-0 z-10 -mx-5 flex items-start justify-between gap-3 border-b bg-background px-5 py-3">
            <Dialog.Title className="min-w-0 self-center text-xl font-bold break-words">{title}</Dialog.Title>
            <Dialog.Close render={<Button variant="ghost" size="icon" />} aria-label={t("close")} title={t("close")}>
              <X aria-hidden />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
