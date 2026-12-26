// No "server-only" here: tests import this module.
// The scheduled check's warnings: one at 80% of a target and one when it is missed, for each clock.
import { clockOf, type Pause, type Rule } from "@/lib/sla";
import { raiseSlaAlert, runningClocks } from "../db";

export async function sendSlaAlerts(now = Date.now()) {
  let alerts = 0;
  for (const clock of await runningClocks()) {
    const { state } = clockOf({ createdAt: clock.createdAt, pauses: clock.pauses as Pause[], now }, clock.rule as Rule);
    if (state !== "AT_RISK" && state !== "BREACHED") continue;
    const breach = state === "BREACHED";
    if (breach ? clock.breachWarned : clock.riskWarned) continue;
    if (await raiseSlaAlert(clock.ticketId, clock.clock, breach)) alerts++;
  }
  return { alerts };
}
