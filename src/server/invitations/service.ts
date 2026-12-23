// No "server-only" here: tests import this module.
import { z } from "zod";
import type { AuditAction } from "../audit-actions";
import { type Actor, type AuditInput, recordAudit, type Tx, withActor } from "../db";
import { sendInvitationEmail } from "../email";
import { AccessDeniedError } from "../errors";
import { assertAdmin } from "../permissions";
import { invitationLink, newInvitationToken } from "./token";

export type InvitationFailure =
  "INVALID_INPUT" | "WORKSPACE_REQUIRED" | "ACCOUNT_EXISTS" | "PENDING_EXISTS" | "NOT_OPEN";
type Failure = { ok: false; code: InvitationFailure; invitationId?: string };
type Sent = { ok: true; data: { id: string; emailStatus: "SENT" | "FAILED" } };

const createSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  role: z.enum(["USER", "TECHNICAL", "ADMIN"]),
  workspaceIds: z.array(z.string().max(100)).max(100),
});

export type InvitationState = "pending" | "expired" | "accepted" | "revoked";

const ENTITY = "invitation";
function stateOf(i: { acceptedAt: Date | null; revokedAt: Date | null; expiresAt: Date }, now: Date): InvitationState {
  if (i.acceptedAt) return "accepted";
  if (i.revokedAt) return "revoked";
  return i.expiresAt <= now ? "expired" : "pending";
}

const isOpen = (i: { acceptedAt: Date | null; revokedAt: Date | null }) => !i.acceptedAt && !i.revokedAt;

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

/** Why this email cannot get another invitation now, if it cannot. Holds a lock until the transaction ends. */
async function conflictFor(tx: Tx, email: string, exceptId?: string): Promise<Failure | undefined> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`invitation:${email}`}))`;
  if (await tx.user.findUnique({ where: { email }, select: { id: true } })) {
    return { ok: false, code: "ACCOUNT_EXISTS" };
  }
  const pending = await tx.invitation.findFirst({
    where: { email, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() }, NOT: { id: exceptId } },
    select: { id: true },
  });
  if (pending) return { ok: false, code: "PENDING_EXISTS", invitationId: pending.id };
}

async function findOrDeny(tx: Tx, id: string) {
  const invitation = await tx.invitation.findUnique({ where: { id }, include: { workspaces: true } });
  if (!invitation) throw new AccessDeniedError({ code: "NOT_FOUND", entityType: ENTITY, entityId: id });
  return invitation;
}

// Runs after the invitation is committed. A failure leaves it in place, to be resent.
async function deliver(actor: Actor, id: string, email: string, token: string, tokenHash: string): Promise<Sent> {
  let emailStatus: "SENT" | "FAILED" = "SENT";
  try {
    await sendInvitationEmail(email, invitationLink(process.env.BETTER_AUTH_URL!, token));
  } catch (error) {
    // The error may quote the message, and the message holds the link: log its kind only.
    console.error("Could not send an invitation email:", error instanceof Error ? error.name : "unknown error");
    emailStatus = "FAILED";
  }
  // Delivery status is bookkeeping, not audited (docs/05). The hash keeps a late result off a newer link.
  await withActor(actor, (tx) => tx.invitation.updateMany({ where: { id, tokenHash }, data: { emailStatus } }));
  return { ok: true, data: { id, emailStatus } };
}

export async function createInvitation(actor: Actor, input: unknown): Promise<Sent | Failure> {
  const { token, tokenHash, expiresAt } = newInvitationToken();

  const created = await withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, ENTITY);
    const parsed = createSchema.safeParse(input);
    if (!parsed.success) return { ok: false, code: "INVALID_INPUT" } as const;

    const { email, role } = parsed.data;
    // Administrators access every company, so none is stored for them.
    const workspaceIds = role === "ADMIN" ? [] : [...new Set(parsed.data.workspaceIds)];
    if (role !== "ADMIN" && workspaceIds.length === 0) return { ok: false, code: "WORKSPACE_REQUIRED" } as const;
    const available = await tx.workspace.count({ where: { id: { in: workspaceIds }, archivedAt: null } });
    if (available !== workspaceIds.length) return { ok: false, code: "INVALID_INPUT" } as const;

    const conflict = await conflictFor(tx, email);
    if (conflict) return conflict;

    const { id } = await tx.invitation.create({
      data: { email, role, tokenHash, expiresAt, invitedById: actor.id },
    });
    await tx.invitationWorkspace.createMany({
      data: workspaceIds.map((workspaceId) => ({ invitationId: id, workspaceId })),
    });
    await auditPerCompany(tx, actor, "invitation.created", workspaceIds, { entityId: id, after: { email, role } });
    return { ok: true, id, email } as const;
  });

  if (!created.ok) return created;
  return deliver(actor, created.id, created.email, token, tokenHash);
}

export async function resendInvitation(actor: Actor, id: string): Promise<Sent | Failure> {
  const { token, tokenHash, expiresAt } = newInvitationToken();

  const renewed = await withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, ENTITY);
    const invitation = await findOrDeny(tx, id);
    if (!isOpen(invitation)) return { ok: false, code: "NOT_OPEN" } as const;
    const conflict = await conflictFor(tx, invitation.email, id);
    if (conflict) return conflict;

    // The conditions are checked again by the update, in case it was accepted a moment ago.
    const { count } = await tx.invitation.updateMany({
      where: { id, acceptedAt: null, revokedAt: null },
      data: { tokenHash, expiresAt, emailStatus: "PENDING" },
    });
    if (count !== 1) return { ok: false, code: "NOT_OPEN" } as const;

    const workspaceIds = invitation.workspaces.map((w) => w.workspaceId);
    await auditPerCompany(tx, actor, "invitation.resent", workspaceIds, {
      entityId: id,
      before: { expiresAt: invitation.expiresAt.toISOString() },
      after: { email: invitation.email, expiresAt: expiresAt.toISOString() },
    });
    return { ok: true, email: invitation.email } as const;
  });

  if (!renewed.ok) return renewed;
  return deliver(actor, id, renewed.email, token, tokenHash);
}

export async function revokeInvitation(
  actor: Actor,
  id: string,
): Promise<{ ok: true; data: { id: string } } | Failure> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, ENTITY);
    const invitation = await findOrDeny(tx, id);
    const revokedAt = new Date();
    const { count } = await tx.invitation.updateMany({
      where: { id, acceptedAt: null, revokedAt: null },
      data: { revokedAt },
    });
    if (count !== 1) return { ok: false, code: "NOT_OPEN" } as const;

    const workspaceIds = invitation.workspaces.map((w) => w.workspaceId);
    await auditPerCompany(tx, actor, "invitation.revoked", workspaceIds, {
      entityId: id,
      after: { email: invitation.email, revokedAt: revokedAt.toISOString() },
    });
    return { ok: true, data: { id } } as const;
  });
}

export async function listInvitations(actor: Actor) {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, ENTITY);
    const invitations = await tx.invitation.findMany({
      orderBy: { createdAt: "desc" },
      include: { workspaces: { include: { workspace: { select: { name: true } } } } },
    });
    const now = new Date();

    return invitations.map((i) => ({
      id: i.id,
      email: i.email,
      role: i.role,
      companies: i.workspaces.map((w) => w.workspace.name).sort(),
      state: stateOf(i, now),
      emailStatus: i.emailStatus,
      expiresAt: i.expiresAt,
    }));
  });
}

/** The companies an invitation may include. */
export async function listInvitableCompanies(actor: Actor) {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, ENTITY);
    return tx.workspace.findMany({
      where: { archivedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    });
  });
}
