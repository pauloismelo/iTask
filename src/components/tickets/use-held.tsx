"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, startTransition, useState } from "react";
import { Button } from "@/components/ui/button";
import { adopt, finish, type Held, inConflict, start, typed } from "@/lib/held";

/** A typed field that follows the server while untouched, and keeps what is being typed. */
export function useHeld(value: string) {
  const [state, setState] = useState<Held>({ text: value, base: value });
  const held = adopt(state, value);
  if (held !== state) setState(held);

  return {
    text: held.text,
    /** What the server holds as far as this field knows, counting a save on its way. */
    seen: held.sent ?? held.base,
    conflict: inConflict(held, value),
    type: (text: string) => setState((current) => typed(current, text)),
    start: () => setState(start),
    // With the screen drawn again by the save, not before it: the old value would show for a moment.
    finish: (saved: boolean) => startTransition(() => setState((current) => finish(current, saved))),
    /** Having seen their value, goes on to save over it. */
    keep: () => setState((current) => start({ ...current, base: value })),
    use: () => setState({ text: value, base: value }),
  };
}

/** Shown under a field that someone else changed while it was being typed in. */
export function Conflict({ theirs, onKeep, onUse }: { theirs: ReactNode; onKeep: () => void; onUse: () => void }) {
  const t = useTranslations("Tickets");
  return (
    <span className="flex flex-col items-start gap-1">
      <span role="alert" className="break-words">
        {t("theirValue")} <strong className="whitespace-pre-wrap">{theirs || t("theirEmpty")}</strong>
      </span>
      <span className="flex gap-1">
        <Button type="button" variant="outline" size="xs" onClick={onKeep}>
          {t("keepMine")}
        </Button>
        <Button type="button" variant="outline" size="xs" onClick={onUse}>
          {t("useTheirs")}
        </Button>
      </span>
    </span>
  );
}
