// No "server-only" here: tests import this module.
// The scheduled check's warnings: one at 80% of a target and one when it is missed, for each clock.
import { clockOf, type Pause, type Rule } from "@/lib/sla";
import { raiseSlaAlert, runningClocks, silenceSlaAlert } from "../db";

/** Where a clock stood at a past moment, a pause then going on counted up to it. */
function stateAt(clock: { createdAt: number; pauses: unknown; rule: unknown }, at: number) {
  const pauses = (clock.pauses as { from: number; to: number | null }[])
    .filter((pause) => pause.from < at)
    .map((pause) => ({ from: pause.from, to: Math.min(pause.to ?? at, at) }));
  return clockOf({ createdAt: clock.createdAt, pauses, now: at }, clock.rule as Rule).state;
}

export async function sendSlaAlerts(now = Date.now()) {
  let alerts = 0;
  for (const clock of await runningClocks()) {
    let { riskWarned, breachWarned } = clock;
    // What was already due when the schedule started counts as warned.
    if (clock.alertsSince !== undefined && !breachWarned) {
      const then = stateAt(clock, clock.alertsSince);
      if (then === "BREACHED" || (then === "AT_RISK" && !riskWarned)) {
        riskWarned = true;
        breachWarned = then === "BREACHED";
        await silenceSlaAlert(clock.ticketId, clock.clock, breachWarned);
      }
    }
    const { state } = clockOf({ createdAt: clock.createdAt, pauses: clock.pauses as Pause[], now }, clock.rule as Rule);
    if (state !== "AT_RISK" && state !== "BREACHED") continue;
    const breach = state === "BREACHED";
    if (breach ? breachWarned : riskWarned) continue;
    if (await raiseSlaAlert(clock.ticketId, clock.clock, breach)) alerts++;
  }
  return { alerts };
}
