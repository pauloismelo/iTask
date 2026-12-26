"use client";

import { useFormatter, useNow, useTranslations } from "next-intl";
import { clocksOf, type TicketSla } from "@/lib/sla";
import { Row } from "./panel-row";

/** A ticket's two clocks in its panel. Their state moves with time, without a reload. */
export function SlaRows({ sla, timeZone }: { sla: TicketSla; timeZone: string }) {
  const t = useTranslations("SlaState");
  const format = useFormatter();
  const now = useNow({ updateInterval: 30_000 });
  const clocks = clocksOf(sla, now.getTime());
  const when = (instant: number) => format.dateTime(instant, { dateStyle: "medium", timeStyle: "short", timeZone });

  return (["response", "resolution"] as const).map((kind) => {
    const { state, dueAt, stoppedAt } = clocks[kind];
    return (
      <Row key={kind} label={t(kind)}>
        <span className={state === "BREACHED" ? "font-medium text-destructive" : ""}>{t(state)}</span>
        {stoppedAt !== undefined ? (
          <> · {t("stopped", { when: when(stoppedAt) })}</>
        ) : (
          dueAt !== undefined && <> · {t("due", { when: when(dueAt) })}</>
        )}
      </Row>
    );
  });
}
