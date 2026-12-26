"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import type { NotificationItem } from "@/lib/notifications";

/** One notification: who did what, on which ticket, where and when. */
export function Item({ item, onOpen }: { item: NotificationItem; onOpen?: () => void }) {
  const t = useTranslations("Notifications");
  const format = useFormatter();

  return (
    <Link
      href={item.href}
      onClick={onOpen}
      className={`flex flex-col gap-0.5 rounded-md p-2 text-sm break-words hover:bg-muted ${item.read ? "" : "bg-accent/60"}`}
    >
      <span className={item.read ? "" : "font-medium"}>
        {!item.read && (
          <span className="mr-2 rounded-full bg-primary px-1.5 py-px text-xs text-primary-foreground">
            {t("unread")}
          </span>
        )}
        {t(item.kind, { actor: item.actor ?? t("someone"), status: item.status ?? "", clock: item.clock ?? "" })}
      </span>
      <span>
        #{item.number} {item.title}
      </span>
      <span className="text-xs text-muted-foreground">
        {item.company} ·{" "}
        {format.dateTime(item.createdAt, { dateStyle: "medium", timeStyle: "short", timeZone: item.timeZone })}
      </span>
    </Link>
  );
}
