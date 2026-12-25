// No "server-only" here: tests import this module.
import { z } from "zod";
import { DESCRIPTION_MAX, PRIORITIES, TITLE_MAX } from "@/lib/ticket";
import { archived, missing } from "../boards/shared";
import type { AuditAction } from "../audit-actions";
import { type Actor, recordAudit, type Tx, withActor } from "../db";
import { AccessDeniedError } from "../errors";
import { assigneesOf } from "./people";

export type WorkFailure =
  | "INVALID_INPUT"
  | "INVALID_GROUP"
  | "INVALID_STATUS"
  | "INVALID_ASSIGNEE"
  | "ALREADY_TAKEN"
  | "INVALID_COLUMN"
  | "INVALID_VALUE"
  | "TOO_MANY_FILES"
  | "ARCHIVED"
  | "CHANGED";
type Result = { ok: true; data: { id: string } } | { ok: false; code: WorkFailure };
type Change = { title?: string; description?: string; priority?: (typeof PRIORITIES)[number]; statusId?: string };

const schema = z
  .strictObject({
    title: z.string().trim().min(1).max(TITLE_MAX),
    description: z.string().trim().max(DESCRIPTION_MAX),
    priority: z.enum(PRIORITIES),
    statusId: z.string().max(100),
    // What the person was editing from, to refuse saving over a change they have not seen.
    expected: z.strictObject({ title: z.string().max(TITLE_MAX), description: z.string() }).partial(),
  })
  .partial()
  .refine((change) => Object.keys(change).some((key) => key !== "expected"));
const idSchema = z.string().min(1).max(100);

const stored = {
  id: true,
  number: true,
  title: true,
  description: true,
  priority: true,
  statusId: true,
  groupId: true,
  assigneeId: true,
  boardId: true,
  workspaceId: true,
  parentId: true,
} as const;

/** Not deleted, and for a subitem neither is its ticket. An Administrator can read those that are. */
export const live = {
  deletedAt: null,
  board: { deletedAt: null },
  OR: [{ parentId: null }, { parent: { deletedAt: null } }],
};

/**
 * Every change to a ticket goes through here: the person must see it and hold the role, and the
 * ticket is locked, so what `change` reads is what it replaces.
 */
export async function onTicket(
  actor: Actor,
  ticketId: string,
  allowed: "staff" | "admin",
  change: (tx: Tx, ticket: Awaited<ReturnType<typeof locked>>) => Promise<Result>,
): Promise<Result> {
  return withActor(actor, async (tx) => {
    const seen = await tx.ticket.findUnique({
      where: { id: ticketId, ...live },
      select: { workspaceId: true, board: { select: { workspace: { select: { archivedAt: true } } } } },
    });
    if (!seen) throw missing("ticket", ticketId);
    const { role } = await tx.user.findUniqueOrThrow({ where: { id: actor.id }, select: { role: true } });
    if (role === "USER" || (allowed === "admin" && role !== "ADMIN")) {
      const { workspaceId } = seen;
      throw new AccessDeniedError({ code: "FORBIDDEN", entityType: "ticket", entityId: ticketId, workspaceId });
    }
    if (seen.board.workspace.archivedAt) return archived;
    return change(tx, await locked(tx, ticketId));
  });
}

async function locked(tx: Tx, id: string) {
  await tx.$executeRaw`SELECT 1 FROM ticket WHERE id = ${id} FOR UPDATE`;
  const ticket = await tx.ticket.findUnique({ where: { id, deletedAt: null }, select: stored });
  if (!ticket) throw missing("ticket", id);
  return ticket;
}

type Stored = Awaited<ReturnType<typeof locked>>;

/** Writes the values that differ, with their entry. Nothing differs, nothing happens. */
async function save(tx: Tx, actor: Actor, ticket: Stored, action: AuditAction, values: Partial<Stored>) {
  const changed = (Object.keys(values) as (keyof Stored)[]).filter((key) => values[key] !== ticket[key]);
  const done = { ok: true, data: { id: ticket.id } } as const;
  if (changed.length === 0) return done;

  const pick = (from: Partial<Stored>) => Object.fromEntries(changed.map((key) => [key, from[key]]));
  await tx.ticket.update({ where: { id: ticket.id }, data: pick(values) });
  await recordAudit(tx, actor, {
    action,
    entityType: "ticket",
    entityId: ticket.id,
    workspaceId: ticket.workspaceId,
    before: pick(ticket),
    after: pick(values),
    metadata: { boardId: ticket.boardId, number: ticket.number },
  });
  return done;
}

/** Title, description, priority and status. Closing and reopening are changes of status. */
export async function updateTicket(actor: Actor, ticketId: string, input: unknown): Promise<Result> {
  return onTicket(actor, ticketId, "staff", async (tx, ticket) => {
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };
    const { expected, ...change }: Change & { expected?: { title?: string; description?: string } } = parsed.data;
    // A subitem has no description.
    if (ticket.parentId && change.description !== undefined) return { ok: false, code: "INVALID_INPUT" };
    const { statusId } = change;
    if (statusId && !(await tx.boardStatus.count({ where: { id: statusId, boardId: ticket.boardId } }))) {
      return { ok: false, code: "INVALID_STATUS" };
    }
    const unseen = (["title", "description"] as const).some(
      (field) =>
        change[field] !== undefined &&
        expected?.[field] !== undefined &&
        expected[field] !== ticket[field] &&
        change[field] !== ticket[field],
    );
    if (unseen) return { ok: false, code: "CHANGED" };
    return save(tx, actor, ticket, "ticket.updated", change);
  });
}

export async function moveTicket(actor: Actor, ticketId: string, groupId: unknown): Promise<Result> {
  return onTicket(actor, ticketId, "staff", async (tx, ticket) => {
    // A subitem is always in its ticket's group: it moves with it.
    if (ticket.parentId) throw missing("ticket", ticket.id);
    const target = idSchema.safeParse(groupId);
    const where = { id: target.data, boardId: ticket.boardId, deletedAt: null };
    if (!target.success || !(await tx.boardGroup.count({ where }))) return { ok: false, code: "INVALID_GROUP" };
    return save(tx, actor, ticket, "ticket.moved", { groupId: target.data });
  });
}

/** For whoever gets there first: the lock makes the second one read that it has an assignee. */
export async function takeTicket(actor: Actor, ticketId: string): Promise<Result> {
  return onTicket(actor, ticketId, "staff", async (tx, ticket) => {
    if (ticket.assigneeId && ticket.assigneeId !== actor.id) return { ok: false, code: "ALREADY_TAKEN" };
    return save(tx, actor, ticket, "ticket.taken", { assigneeId: actor.id });
  });
}

export async function assignTicket(actor: Actor, ticketId: string, assigneeId: unknown): Promise<Result> {
  return onTicket(actor, ticketId, "admin", async (tx, ticket) => {
    const person = idSchema.nullable().safeParse(assigneeId);
    if (!person.success) return { ok: false, code: "INVALID_ASSIGNEE" };
    if (person.data && person.data !== ticket.assigneeId) {
      const allowed = await assigneesOf(tx, ticket.workspaceId, person.data);
      if (allowed.length === 0) return { ok: false, code: "INVALID_ASSIGNEE" };
    }
    return save(tx, actor, ticket, "ticket.assigned", { assigneeId: person.data });
  });
}
