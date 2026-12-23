// No "server-only" here: tests import this module.
import { z } from "zod";
import type { AuditAction } from "../audit-actions";
import { type Actor, type AuditInput, recordAudit, type Tx, withActor } from "../db";
import { AccessDeniedError } from "../errors";
import { assertAdmin } from "../permissions";

export type PeopleFailure = "INVALID_INPUT" | "WORKSPACE_REQUIRED" | "OWN_ACCOUNT" | "LAST_ADMIN";
type Result = { ok: true; data: { id: string } } | { ok: false; code: PeopleFailure };

const ENTITY = "user";

const updateSchema = z.object({
  role: z.enum(["USER", "TECHNICAL", "ADMIN"]),
  workspaceIds: z.array(z.string().max(100)).max(1000),
});

async function findOrDeny(tx: Tx, id: string) {
  const person = await tx.user.findUnique({
    where: { id },
    include: { memberships: { include: { workspace: { select: { archivedAt: true } } } } },
  });
  if (!person) throw new AccessDeniedError({ code: "NOT_FOUND", entityType: ENTITY, entityId: id });
  return person;
}
type Person = Awaited<ReturnType<typeof findOrDeny>>;

/**
 * Every change to a person goes through here. One runs at a time, so two of them
 * cannot each count the other's Administrator as the one who stays.
 */
async function changePerson(
  actor: Actor,
  id: string,
  removesAdministrator: boolean,
  work: (tx: Tx, person: Person) => Promise<Result>,
): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, ENTITY);
    if (id === actor.id) return { ok: false, code: "OWN_ACCOUNT" };

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('people'))`;
    // Again: whoever held the lock before may have just removed this Administrator.
    // It comes before any read, because row-level security shows a demoted person much less.
    await assertAdmin(tx, actor, ENTITY);
    const person = await findOrDeny(tx, id);
    // With no change to oneself, the person acting always remains. Kept as a second line of defence.
    if (removesAdministrator && person.role === "ADMIN" && !person.deactivatedAt) {
      const others = await tx.user.count({ where: { role: "ADMIN", deactivatedAt: null, id: { not: id } } });
      if (others === 0) return { ok: false, code: "LAST_ADMIN" };
    }
    return work(tx, person);
  });
}

// An action touching several companies writes one entry per company.
async function auditPerCompany(
  tx: Tx,
  actor: Actor,
  action: AuditAction,
  workspaceIds: string[],
  fields: Omit<AuditInput, "action" | "entityType" | "workspaceId">,
) {
  for (const workspaceId of workspaceIds.length ? workspaceIds.toSorted() : [undefined]) {
    await recordAudit(tx, actor, { action, entityType: ENTITY, workspaceId, ...fields });
  }
}

const revokeSessions = (tx: Tx, id: string) => tx.$executeRaw`SELECT app.revoke_sessions(${id})`;

/** Sets the role and, for Users and Technicals, which companies they can access. */
export async function updatePerson(actor: Actor, id: string, input: unknown): Promise<Result> {
  const parsed = updateSchema.safeParse(input);
  const removesAdministrator = parsed.success && parsed.data.role !== "ADMIN";

  return changePerson(actor, id, removesAdministrator, async (tx, person) => {
    if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
    const { role } = parsed.data;
    const memberships = person.memberships.map((m) => m.workspaceId);
    let added: string[] = [];
    let removed: string[] = [];

    // Administrators access every company. Their memberships stay, to apply again if the role changes back.
    if (role !== "ADMIN") {
      const selected = [...new Set(parsed.data.workspaceIds)];
      if (selected.length === 0) return { ok: false, code: "WORKSPACE_REQUIRED" };
      const available = await tx.workspace.count({ where: { id: { in: selected }, archivedAt: null } });
      if (available !== selected.length) return { ok: false, code: "INVALID_INPUT" };

      // Archived companies are not offered for selection, so access to them is left alone.
      const current = person.memberships.filter((m) => !m.workspace.archivedAt).map((m) => m.workspaceId);
      added = selected.filter((w) => !current.includes(w));
      removed = current.filter((w) => !selected.includes(w));
    }

    for (const workspaceId of added) {
      await tx.workspaceMember.createMany({ data: [{ workspaceId, userId: id }] });
      await recordAudit(tx, actor, {
        action: "member.added",
        entityType: ENTITY,
        entityId: id,
        workspaceId,
        after: { name: person.name },
      });
    }
    for (const workspaceId of removed) {
      await tx.workspaceMember.deleteMany({ where: { workspaceId, userId: id } });
      await recordAudit(tx, actor, {
        action: "member.removed",
        entityType: ENTITY,
        entityId: id,
        workspaceId,
        before: { name: person.name },
      });
    }

    if (role !== person.role) {
      await tx.user.update({ where: { id }, data: { role } });
      const after = role === "ADMIN" ? memberships : [...memberships, ...added].filter((w) => !removed.includes(w));
      await auditPerCompany(tx, actor, "user.role_changed", after, {
        entityId: id,
        before: { role: person.role },
        after: { name: person.name, role },
      });
      await revokeSessions(tx, id);
    }
    return { ok: true, data: { id } };
  });
}

async function setDeactivated(actor: Actor, id: string, deactivate: boolean): Promise<Result> {
  return changePerson(actor, id, deactivate, async (tx, person) => {
    if (Boolean(person.deactivatedAt) === deactivate) return { ok: true, data: { id } };

    const deactivatedAt = deactivate ? new Date() : null;
    await tx.user.update({ where: { id }, data: { deactivatedAt } });
    const companies = person.role === "ADMIN" ? [] : person.memberships.map((m) => m.workspaceId);
    await auditPerCompany(tx, actor, deactivate ? "user.deactivated" : "user.reactivated", companies, {
      entityId: id,
      before: { deactivatedAt: person.deactivatedAt?.toISOString() ?? null },
      after: { name: person.name, deactivatedAt: deactivatedAt?.toISOString() ?? null },
    });
    if (deactivate) await revokeSessions(tx, id);
    return { ok: true, data: { id } };
  });
}

export const deactivatePerson = (actor: Actor, id: string) => setDeactivated(actor, id, true);
export const reactivatePerson = (actor: Actor, id: string) => setDeactivated(actor, id, false);

/** Everyone, and the companies that can be given to them. */
export async function listPeople(actor: Actor) {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, ENTITY);
    const people = await tx.user.findMany({
      orderBy: [{ name: "asc" }, { email: "asc" }],
      include: { memberships: { include: { workspace: { select: { name: true } } } } },
    });
    const companies = await tx.workspace.findMany({
      where: { archivedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    });

    return {
      companies,
      people: people.map((p) => ({
        id: p.id,
        name: p.name,
        email: p.email,
        role: p.role,
        deactivated: p.deactivatedAt !== null,
        companyIds: p.memberships.map((m) => m.workspaceId),
        companyNames: p.memberships.map((m) => m.workspace.name).sort(),
      })),
    };
  });
}
