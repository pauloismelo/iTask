"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { reloadAction } from "@/app/(app)/w/[workspaceId]/b/[boardId]/actions";
import { watchBoard } from "@/lib/board-watch";

/** Keeps the board showing what other people change. `stamp` is that of what was just drawn. */
export function BoardUpdates({ boardId, stamp, children }: { boardId: string; stamp: string; children: ReactNode }) {
  const t = useTranslations("Board");
  const [paused, setPaused] = useState(false);
  const [gone, setGone] = useState(false);
  const watch = useRef<ReturnType<typeof watchBoard>>(undefined);
  const latest = useRef(stamp);
  // The panel does not yet keep what is being typed through a reload, so the screen waits for it to close.
  const panelOpen = usePathname().includes("/t/");
  const waiting = useRef(panelOpen);

  useEffect(() => {
    latest.current = stamp;
    watch.current?.rendered(stamp);
  }, [stamp]);

  useEffect(() => {
    waiting.current = panelOpen;
  }, [panelOpen]);

  useEffect(() => {
    const started = watchBoard(boardId, latest.current, {
      changed: async () => {
        if (!waiting.current) await reloadAction();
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
  }, [boardId]);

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
      {children}
    </>
  );
}
