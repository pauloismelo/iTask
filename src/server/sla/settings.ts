// No "server-only" here: tests import this module.
import { z } from "zod";
import { DEFAULT_DAYS, DEFAULT_END, DEFAULT_START, DEFAULT_TARGETS, PRIORITY_NAMES } from "@/lib/sla";
import { type Actor, recordAudit, type Tx, withActor } from "../db";
import { AccessDeniedError } from "../errors";
import { assertAdmin } from "../permissions";

export type SlaFailure = "INVALID_INPUT" | "ARCHIVED" | "HOLIDAY_TAKEN";
type Result = { ok: true; data: null } | { ok: false; code: SlaFailure };

const ENTITY = "workspace";
const done = { ok: true, data: null } as const;
const invalid = { ok: false, code: "INVALID_INPUT" } as const;

// "24:00" is the end of the day.
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/)
  .transform((text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3)));
const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const target = z.object({ value: z.number().int().min(1).max(999), unit: z.enum(["HOURS", "DAYS"]) });
const targets = z.object({ response: target, resolution: target, aroundClock: z.boolean() });
const schema = z
  .object({
    enabled: z.boolean(),
    days: z
      .array(z.number().int().min(1).max(7))
      .min(1)
      .transform((days) => [...new Set(days)].sort()),
    start: time,
    end: time,
    targets: z.object({ CRITICAL: targets, HIGH: targets, MEDIUM: targets, LOW: targets }),
  })
  .refine(({ start, end }) => start < end);

const holiday = z.object({ day: z.iso.date(), name: z.string().trim().min(1).max(100) });

/** For an Administrator only: the company, or the refusal that is recorded. */
async function companyFor(tx: Tx, actor: Actor, id: string) {
  await assertAdmin(tx, actor, ENTITY);
  // Locked, so two saves do not write over each other's "before".
  await tx.$executeRaw`SELECT 1 FROM workspace WHERE id = ${id} FOR UPDATE`;
  const company = await tx.workspace.findUnique({ where: { id } });
  if (!company) throw new AccessDeniedError({ code: "NOT_FOUND", entityType: ENTITY, entityId: id.slice(0, 100) });
  return company;
}

/** What is set, or what would apply if it were saved as it is. */
async function read(tx: Tx, workspaceId: string) {
  const settings = await tx.slaSettings.findUnique({ where: { workspaceId } });
  const rows = await tx.slaTarget.findMany({ where: { workspaceId } });
  const set = Object.fromEntries(
    PRIORITY_NAMES.map((priority) => {
      const row = rows.find((r) => r.priority === priority);
      return [
        priority,
        row
          ? {
              response: { value: row.responseValue, unit: row.responseUnit },
              resolution: { value: row.resolutionValue, unit: row.resolutionUnit },
              aroundClock: row.aroundClock,
            }
          : DEFAULT_TARGETS[priority],
      ];
    }),
  ) as typeof DEFAULT_TARGETS;
  return {
    saved: settings !== null,
    enabled: settings?.enabled ?? false,
    days: settings?.workingDays ?? DEFAULT_DAYS,
    start: clock(settings?.dayStart ?? DEFAULT_START),
    end: clock(settings?.dayEnd ?? DEFAULT_END),
    targets: set,
  };
}

export async function getSlaSettings(actor: Actor, workspaceId: string) {
  return withActor(actor, async (tx) => {
    const company = await companyFor(tx, actor, workspaceId);
    const holidays = await tx.slaHoliday.findMany({ where: { workspaceId }, orderBy: { day: "asc" } });
    const { id, name, timeZone, archivedAt } = company;
    return {
      company: { id, name, timeZone, archived: archivedAt !== null },
      ...(await read(tx, workspaceId)),
      holidays: holidays.map((h) => ({ day: h.day.toISOString().slice(0, 10), name: h.name })),
    };
  });
}

export async function saveSlaSettings(actor: Actor, workspaceId: string, input: unknown): Promise<Result> {
  return withActor(actor, async (tx) => {
    const company = await companyFor(tx, actor, workspaceId);
    const parsed = schema.safeParse(input);
    if (!parsed.success) return invalid;
    if (company.archivedAt) return { ok: false, code: "ARCHIVED" };
    const next = parsed.data;

    const { saved, ...now } = await read(tx, workspaceId);
    const before: Record<string, unknown> = { ...now, ...now.targets };
    const after: Record<string, unknown> = {
      ...next,
      start: clock(next.start),
      end: clock(next.end),
      ...next.targets,
    };
    // Compared as text: the objects are built in the same order.
    const changed = ["enabled", "days", "start", "end", ...PRIORITY_NAMES].filter(
      (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]),
    );
    // The first save writes the rows, even with nothing but the defaults.
    if (saved && changed.length === 0) return done;

    const settings = { enabled: next.enabled, workingDays: next.days, dayStart: next.start, dayEnd: next.end };
    await tx.slaSettings.upsert({ where: { workspaceId }, create: { workspaceId, ...settings }, update: settings });
    for (const priority of PRIORITY_NAMES) {
      const { response, resolution, aroundClock } = next.targets[priority];
      const row = {
        responseValue: response.value,
        responseUnit: response.unit,
        resolutionValue: resolution.value,
        resolutionUnit: resolution.unit,
        aroundClock,
      };
      await tx.slaTarget.upsert({
        where: { workspaceId_priority: { workspaceId, priority } },
        create: { workspaceId, priority, ...row },
        update: row,
      });
    }
    if (changed.length === 0) return done;
    const pick = (from: Record<string, unknown>) => Object.fromEntries(changed.map((key) => [key, from[key]]));
    await recordAudit(tx, actor, {
      action: "sla.updated",
      entityType: ENTITY,
      entityId: workspaceId,
      workspaceId,
      before: pick(before) as object,
      after: pick(after) as object,
    });
    return done;
  });
}

export async function addHoliday(actor: Actor, workspaceId: string, input: unknown): Promise<Result> {
  return withActor(actor, async (tx) => {
    const company = await companyFor(tx, actor, workspaceId);
    const parsed = holiday.safeParse(input);
    if (!parsed.success) return invalid;
    if (company.archivedAt) return { ok: false, code: "ARCHIVED" };
    const { name } = parsed.data;
    const day = new Date(parsed.data.day);
    // The company is locked, so nobody adds the same day meanwhile.
    if (await tx.slaHoliday.count({ where: { workspaceId, day } })) return { ok: false, code: "HOLIDAY_TAKEN" };

    await tx.slaHoliday.create({ data: { workspaceId, day, name } });
    await recordAudit(tx, actor, {
      action: "sla.holiday_added",
      entityType: ENTITY,
      entityId: workspaceId,
      workspaceId,
      after: { day: parsed.data.day, name },
    });
    return done;
  });
}

export async function removeHoliday(actor: Actor, workspaceId: string, day: string): Promise<Result> {
  return withActor(actor, async (tx) => {
    const company = await companyFor(tx, actor, workspaceId);
    const parsed = z.iso.date().safeParse(day);
    if (!parsed.success) return invalid;
    if (company.archivedAt) return { ok: false, code: "ARCHIVED" };

    const where = { workspaceId_day: { workspaceId, day: new Date(parsed.data) } };
    const found = await tx.slaHoliday.findUnique({ where });
    // Already gone: nothing to do, and nothing to record.
    if (!found) return done;
    await tx.slaHoliday.delete({ where });
    await recordAudit(tx, actor, {
      action: "sla.holiday_removed",
      entityType: ENTITY,
      entityId: workspaceId,
      workspaceId,
      before: { day: parsed.data, name: found.name },
    });
    return done;
  });
}
