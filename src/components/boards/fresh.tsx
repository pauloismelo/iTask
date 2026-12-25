"use client";

import { type ComponentProps, createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { freshIds, type Item } from "@/lib/fresh";

const SHOWN_FOR = 5_000;

/** Whether what is being drawn came from other people's changes, not from the person's own action. */
export const Incoming = createContext<() => boolean>(() => false);

/**
 * The ids to highlight for a few seconds. Give it everything there is, not only what a filter shows,
 * or clearing a search would look like news.
 */
export function useFresh(items: Item[]) {
  const incoming = useContext(Incoming);
  const seen = useRef<Map<string, string>>(undefined);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());

  // The list is a new one at each drawing, and comparing it is cheap.
  useEffect(() => {
    const before = seen.current;
    seen.current = new Map(items.map((item) => [item.id, item.version]));
    const added = before && incoming() ? freshIds(before, items) : [];
    if (added.length === 0) return;
    setFresh((current) => new Set([...current, ...added]));
    timers.current.add(
      setTimeout(() => setFresh((current) => new Set([...current].filter((id) => !added.includes(id)))), SHOWN_FOR),
    );
  }, [items, incoming]);

  useEffect(() => {
    const running = timers.current;
    return () => running.forEach(clearTimeout);
  }, []);

  return fresh;
}

/** A still color: nothing moves or flashes. */
export const FRESH = "data-fresh:bg-sky-100 dark:data-fresh:bg-sky-950";

const Fresh = createContext<ReadonlySet<string>>(new Set());

/** For a list the server draws: says which of its items are new or changed. */
export function FreshList({ items, children }: { items: Item[]; children: ReactNode }) {
  return <Fresh value={useFresh(items)}>{children}</Fresh>;
}

export function FreshItem({ id, className, ...props }: ComponentProps<"li"> & { id: string }) {
  const fresh = useContext(Fresh).has(id);
  return <li {...props} data-fresh={fresh || undefined} className={`${className} ${FRESH}`} />;
}
