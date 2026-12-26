import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Item } from "@/components/notifications/item";
import { MarkAll } from "@/components/notifications/mark-all";
import { requirePageActor } from "@/server/actor";
import { listPage } from "@/server/notifications/service";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Notifications");
  return { title: t("title") };
}

export default async function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  const actor = await requirePageActor();
  const t = await getTranslations("Notifications");
  const { page, items, older, unread } = await listPage(actor, (await searchParams).page);
  const link = "text-sm underline underline-offset-4";

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      {unread > 0 && <MarkAll />}
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {items.map((item) => (
            <li key={item.id} className="rounded-md border">
              <Item item={item} />
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-4">
        {page > 1 && (
          <Link href={`/notifications?page=${page - 1}`} className={link}>
            {t("newer")}
          </Link>
        )}
        {older && (
          <Link href={`/notifications?page=${page + 1}`} className={link}>
            {t("older")}
          </Link>
        )}
      </div>
    </div>
  );
}
