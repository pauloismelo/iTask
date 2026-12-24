"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { reloadAction } from "@/app/(app)/w/[workspaceId]/b/[boardId]/actions";
import { Button } from "@/components/ui/button";
import { watchBoard } from "@/lib/board-watch";
import { notAView } from "../shell/activity-tracker";

/** Keeps the board showing what other people change. `stamp` is that of what was just drawn. */
export function BoardUpdates({ boardId, stamp, children }: { boardId: string; stamp: string; children: ReactNode }) {
  const t = useTranslations("Board");
  const [paused, setPaused] = useState(false);
  const [gone, setGone] = useState(false);
  const watch = useRef<ReturnType<typeof watchBoard>>(undefined);
  const latest = useRef(stamp);
  const router = useRouter();
  const pathname = usePathname();
  // Whether the person was told that the ticket they had open went away.
  const [closed, setClosed] = useState(false);
  const address = useRef(pathname);

  useEffect(() => {
    latest.current = stamp;
    watch.current?.rendered(stamp);
  }, [stamp]);

  useEffect(() => {
    address.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const started = watchBoard(boardId, latest.current, {
      changed: reloadAction,
      open: () => address.current.split("/t/")[1],
      closed: () => {
        const board = address.current.split("/t/")[0];
        notAView(board);
        setClosed(true);
        router.replace(`${board}${window.location.search}`, { scroll: false });
      },
      gone: () => setGone(true),
      signedOut: () => {
        const next = `${window.location.pathname}${window.location.search}`;
        // A full load on purpose: nothing of the signed-in screens stays in memory.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign(`/sign-in?next=${encodeURIComponent(next)}`);
      },
      paused: setPaused,
    });
    watch.current = started;
    return started.stop;
  }, [boardId, router]);

  if (gone) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert">{t("gone")}</p>
        <Link href="/" className="text-sm underline underline-offset-4">
          {t("home")}
        </Link>
      </div>
    );
  }
  return (
    <>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {paused && t("paused")}
      </p>
      {closed && !pathname.includes("/t/") && (
        <p className="flex items-baseline gap-2">
          <span role="alert">{t("ticketGone")}</span>
          <Button variant="ghost" size="xs" onClick={() => setClosed(false)}>
            {t("dismiss")}
          </Button>
        </p>
      )}
      {children}
    </>
  );
}
