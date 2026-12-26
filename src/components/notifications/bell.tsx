"use client";

import { Popover } from "@base-ui/react/popover";
import Link from "next/link";
import { Bell as BellIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { markAllReadAction, recentNotificationsAction } from "@/app/(app)/notifications/actions";
import { Button } from "@/components/ui/button";
import { MOST, type NotificationItem } from "@/lib/notifications";
import { UNREAD_CHANGED } from "@/lib/unread-watch";
import { Item } from "./item";

/** The number of unread notifications, and on opening, the most recent ones. */
export function Bell({ unread }: { unread: number }) {
  const t = useTranslations("Notifications");
  const [open, setOpen] = useState(false);
  // Asked for each time it opens, so what is shown is what there is now.
  const [items, setItems] = useState<NotificationItem[] | "failed">();

  async function load() {
    const result = await recentNotificationsAction().catch(() => undefined);
    setItems(result?.ok ? result.data : "failed");
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load();
        else setItems(undefined);
      }}
    >
      <Popover.Trigger
        render={<Button variant="ghost" size="icon" />}
        aria-label={t("bell", { count: unread })}
        className="relative"
      >
        <BellIcon aria-hidden className="size-5" />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute top-0 -right-1 rounded-full bg-destructive px-1.5 text-[0.7rem] leading-4 font-bold text-white dark:text-background"
          >
            {unread > MOST ? `${MOST}+` : unread}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={4} align="end" className="z-40">
          <Popover.Popup className="flex max-h-[70vh] w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-2 surface p-2 shadow-lg">
            <Popover.Title className="px-2 font-semibold">{t("title")}</Popover.Title>
            {items === undefined && <p className="px-2 text-sm text-muted-foreground">{t("loading")}</p>}
            {items === "failed" && (
              <p role="alert" className="px-2 text-sm text-destructive">
                {t("failed")}
              </p>
            )}
            {Array.isArray(items) && (
              <>
                {items.length === 0 && <p className="px-2 text-sm text-muted-foreground">{t("none")}</p>}
                {/* Only the list scrolls, so what is below it stays in reach. */}
                <ul className="flex min-h-0 flex-col gap-1 overflow-y-auto">
                  {items.map((item) => (
                    <li key={item.id}>
                      <Item item={item} onOpen={() => setOpen(false)} />
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="flex items-center justify-between gap-2 border-t pt-2">
              <Link href="/notifications" onClick={() => setOpen(false)} className="link px-2 text-sm">
                {t("all")}
              </Link>
              {unread > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    await markAllReadAction();
                    document.dispatchEvent(new Event(UNREAD_CHANGED));
                    await load();
                  }}
                >
                  {t("markAll")}
                </Button>
              )}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
