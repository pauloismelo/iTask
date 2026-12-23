// No "server-only" here: tests import this module.
import { z } from "zod";
import { parseTimeZone } from "@/lib/time-zone";
import { type Actor, recordAudit, type Tx, withActor } from "../db";
import { AccessDeniedError } from "../errors";
import { assertAdmin } from "../permissions";

export type CompanyFailure = "INVALID_NAME" | "INVALID_TIME_ZONE" | "NAME_TAKEN";
type Result = { ok: true; data: { id: string } } | { ok: false; code: CompanyFailure };

const ENTITY = "workspace";

const schema = z.object({
  name: z.string().trim().min(1).max(100),
  timeZone: z
    .string()
    .max(100)
    .transform((value, context) => {
      const zone = parseTimeZone(value);
      if (zone) return zone;
      context.addIssue({ code: "custom" });
      return z.NEVER;
    }),
});

function parse(input: unknown) {
  const parsed = schema.safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data } as const;
  const code = parsed.error.issues[0].path[0] === "timeZone" ? "INVALID_TIME_ZONE" : "INVALID_NAME";
  return { ok: false, code } as const;
}

// The unique index is what decides, so two requests at the same moment cannot both win.
async function reportingTakenName(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002") return { ok: false, code: "NAME_TAKEN" };
    throw error;
  }
}

// Locks the row, so the "before" in the audit entry is what this change replaces.
async function lockOrDeny(tx: Tx, id: string) {
  await tx.$executeRaw`SELECT 1 FROM workspace WHERE id = ${id} FOR UPDATE`;
  const company = await tx.workspace.findUnique({ where: { id } });
  if (!company) throw new AccessDeniedError({ code: "NOT_FOUND", entityType: ENTITY, entityId: id });
  return company;
}

export async function createCompany(actor: Actor, input: unknown): Promise<Result> {
  return reportingTakenName(() =>
    withActor(actor, async (tx) => {
      await assertAdmin(tx, actor, ENTITY);
      const parsed = parse(input);
      if (!parsed.ok) return parsed;

      const { id } = await tx.workspace.create({ data: parsed.data });
      await recordAudit(tx, actor, {
        action: "workspace.created",
        entityType: ENTITY,
        entityId: id,
        workspaceId: id,
        after: parsed.data,
      });
      return { ok: true, data: { id } };
    }),
  );
}

export async function updateCompany(actor: Actor, id: string, input: unknown): Promise<Result> {
  return reportingTakenName(() =>
    withActor(actor, async (tx) => {
      await assertAdmin(tx, actor, ENTITY);
      const parsed = parse(input);
      if (!parsed.ok) return parsed;
      const company = await lockOrDeny(tx, id);

      const changed = (["name", "timeZone"] as const).filter((field) => company[field] !== parsed.data[field]);
      if (changed.length === 0) return { ok: true, data: { id } };

      await tx.workspace.update({ where: { id }, data: parsed.data });
      await recordAudit(tx, actor, {
        action: "workspace.updated",
        entityType: ENTITY,
        entityId: id,
        workspaceId: id,
        before: Object.fromEntries(changed.map((field) => [field, company[field]])),
        // The name helps a reader even when it did not change.
        after: { name: parsed.data.name, ...Object.fromEntries(changed.map((field) => [field, parsed.data[field]])) },
      });
      return { ok: true, data: { id } };
    }),
  );
}

export async function setCompanyArchived(actor: Actor, id: string, archived: boolean): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, ENTITY);
    const company = await lockOrDeny(tx, id);
    if (Boolean(company.archivedAt) === archived) return { ok: true, data: { id } };

    const archivedAt = archived ? new Date() : null;
    await tx.workspace.update({ where: { id }, data: { archivedAt } });
    await recordAudit(tx, actor, {
      action: archived ? "workspace.archived" : "workspace.restored",
      entityType: ENTITY,
      entityId: id,
      workspaceId: id,
      before: { archivedAt: company.archivedAt?.toISOString() ?? null },
      after: { name: company.name, archivedAt: archivedAt?.toISOString() ?? null },
    });
    return { ok: true, data: { id } };
  });
}

export async function listCompanies(actor: Actor) {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, ENTITY);
    const companies = await tx.workspace.findMany({ orderBy: { name: "asc" } });
    return companies.map((c) => ({ id: c.id, name: c.name, timeZone: c.timeZone, archived: c.archivedAt !== null }));
  });
}

const summary = (c: { id: string; name: string; archivedAt: Date | null }) => ({
  id: c.id,
  name: c.name,
  archived: c.archivedAt !== null,
});

/** The companies the person can open. Row-level security decides which. */
export async function listMyCompanies(actor: Actor) {
  return withActor(actor, async (tx) => (await tx.workspace.findMany({ orderBy: { name: "asc" } })).map(summary));
}

/** One company. Missing and forbidden look the same, and either is recorded. */
export async function getCompany(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const company = await tx.workspace.findUnique({ where: { id } });
    if (!company) throw new AccessDeniedError({ code: "NOT_FOUND", entityType: ENTITY, entityId: id.slice(0, 100) });
    return summary(company);
  });
}
