// No "server-only" here: tests import this module.
import type { Role } from "@/generated/prisma/client";
import { PRIORITY_NAMES, type Rule, type TicketSla } from "@/lib/sla";
import type { Tx } from "../db";

/**
 * The clocks of these tickets, by ticket. Nothing at all for a User, or while the company has SLA
 * off: there is then no SLA to show. Row-level security refuses a User too.
 */
export async function readSla(tx: Tx, workspaceId: string, role: Role, ticket: { id?: string; boardId?: string }) {
  if (role === "USER") return undefined;
  const settings = await tx.slaSettings.findUnique({ where: { workspaceId } });
  if (!settings?.enabled) return undefined;
  const found = new Map<string, TicketSla>();

  const rows = await tx.ticketSla.findMany({
    where: { ticket: { id: ticket.id, boardId: ticket.boardId, deletedAt: null } },
    select: {
      ticketId: true,
      respondedAt: true,
      resolvedAt: true,
      responseRule: true,
      resolutionRule: true,
      ticket: { select: { createdAt: true, priority: true } },
      pauses: { orderBy: { fromAt: "asc" }, select: { fromAt: true, toAt: true } },
    },
  });
  if (rows.length === 0) return found;

  const { timeZone } = await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
  const targets = await tx.slaTarget.findMany({ where: { workspaceId } });
  const holidays = await tx.slaHoliday.findMany({ where: { workspaceId }, orderBy: { day: "asc" } });
  const hours = {
    days: settings.workingDays,
    start: settings.dayStart,
    end: settings.dayEnd,
    holidays: holidays.map((h) => h.day.toISOString().slice(0, 10)),
  };
  // What counts now, for the clocks still running.
  const current = new Map(
    PRIORITY_NAMES.flatMap((priority) => {
      const row = targets.find((t) => t.priority === priority);
      if (!row) return [];
      const rule = (value: number, unit: "HOURS" | "DAYS"): Rule => ({
        timeZone,
        aroundClock: row.aroundClock,
        hours,
        target: { value, unit },
      });
      const rules = {
        response: rule(row.responseValue, row.responseUnit),
        resolution: rule(row.resolutionValue, row.resolutionUnit),
      };
      return [[priority, rules] as const];
    }),
  );

  for (const row of rows) {
    const now = current.get(row.ticket.priority);
    if (!now) continue;
    found.set(row.ticketId, {
      createdAt: row.ticket.createdAt.getTime(),
      pauses: row.pauses.map((p) => ({ from: p.fromAt.getTime(), to: p.toAt?.getTime() })),
      response: {
        stoppedAt: row.respondedAt?.getTime(),
        rule: (row.responseRule as Rule | null) ?? now.response,
      },
      resolution: {
        stoppedAt: row.resolvedAt?.getTime(),
        rule: (row.resolutionRule as Rule | null) ?? now.resolution,
      },
    });
  }
  return found;
}
