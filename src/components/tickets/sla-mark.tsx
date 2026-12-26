import { useTranslations } from "next-intl";
import type { ClockState } from "@/lib/sla";

const COLOR: Partial<Record<ClockState, string>> = {
  AT_RISK: "font-medium text-amber-700 dark:text-amber-400",
  BREACHED: "font-medium text-destructive",
};

/** A state in words, so that the color is never the only sign of it. */
export function SlaStateText({ state }: { state: ClockState }) {
  const t = useTranslations("SlaState");
  return <span className={COLOR[state]}>{t(state)}</span>;
}
