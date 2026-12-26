import type { ReactNode } from "react";
import { type BoardColor, FILL, SWATCH } from "@/lib/board-colors";

export const PRIORITY_COLOR = { CRITICAL: "red", HIGH: "amber", MEDIUM: "blue", LOW: "slate" } as const;

// Color never carries the meaning alone: the name is beside it.
export function Tag({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="inline-flex max-w-full items-center gap-2">
      <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${SWATCH[color as BoardColor]}`} />
      {children}
    </span>
  );
}

/** A status or priority as a filled cell, with its name written on the color. */
export function Pill({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span
      className={`flex min-h-8 w-full items-center justify-center rounded-sm px-2 text-center font-medium break-words ${FILL[color as BoardColor]}`}
    >
      {children}
    </span>
  );
}
