// No "server-only" here: tests import this module.
import { z } from "zod";
import { COMMENT_MAX } from "@/lib/comment";
import { archived, lockCompany, missing } from "../boards/shared";
import { type Actor, recordAudit, type Tx, withActor } from "../db";
import { AccessDeniedError } from "../errors";
import { assertAdmin } from "../permissions";
import { live } from "./work";

export type CommentFailure = "INVALID_COMMENT" | "CLOSED" | "ARCHIVED";
export type CommentRestoreFailure = "BOARD_DELETED" | "PARENT_DELETED" | "ARCHIVED";
type Result = { ok: true; data: { id: string } } | { ok: false; code: CommentFailure };

const schema = z.strictObject({
  body: z.string().trim().min(1).max(COMMENT_MAX),
  internal: z.boolean().default(false),
});
const editSchema = schema.pick({ body: true }).strict();
const closed = { ok: false, code: "CLOSED" } as const;

/** A ticket or subitem the person can see. Missing and forbidden look the same. */
async function visibleTicket(tx: Tx, id: string) {
  const status = { select: { meaning: true } } as const;
  const ticket = await tx.ticket.findUnique({
    where: { id, ...live },
    select: {
      workspaceId: true,
      boardId: true,
      number: true,
      status,
      parent: { select: { status } },
      board: { select: { workspace: { select: { archivedAt: true } } } },
    },
  });
  if (!ticket) throw missing("ticket", id);
  return ticket;
}

/** Oldest first. Row-level security leaves internal notes out for a User. */
export async function listComments(actor: Actor, ticketId: string) {
  return withActor(actor, async (tx) => {
    await visibleTicket(tx, ticketId);
    return tx.comment.findMany({
      // An Administrator can read the deleted ones, for the trash.
      where: { ticketId, deletedAt: null },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        body: true,
        internal: true,
        createdAt: true,
        editedAt: true,
        author: { select: { id: true, name: true } },
      },
    });
  });
}

export async function createComment(actor: Actor, ticketId: string, input: unknown): Promise<Result> {
  const work = withActor<Result>(actor, async (tx) => {
    const ticket = await visibleTicket(tx, ticketId);
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { ok: false, code: "INVALID_COMMENT" };
    const { body, internal } = parsed.data;
    const { workspaceId, boardId, number } = ticket;
    const { role } = await tx.user.findUniqueOrThrow({ where: { id: actor.id }, select: { role: true } });
    if (role === "USER" && internal) {
      throw new AccessDeniedError({ code: "FORBIDDEN", entityType: "ticket", entityId: ticketId, workspaceId });
    }
    if (ticket.board.workspace.archivedAt) return archived;
    const meanings = [ticket.status.meaning, ticket.parent?.status.meaning];
    if (role === "USER" && meanings.includes("CLOSED")) return closed;

    // The database may move the ticket, and says from where.
    const { id, previousStatusId } = await tx.comment.create({
      data: { workspaceId, ticketId, authorId: actor.id, body, internal },
      select: { id: true, previousStatusId: true },
    });
    await recordAudit(tx, actor, {
      action: "comment.created",
      entityType: "comment",
      entityId: id,
      workspaceId,
      after: { body, internal },
      metadata: { ticketId, boardId, number },
    });
    if (previousStatusId) {
      const { statusId } = await tx.ticket.findUniqueOrThrow({
        where: { id: ticketId },
        select: { statusId: true },
      });
      await recordAudit(tx, actor, {
        action: "ticket.updated",
        entityType: "ticket",
        entityId: ticketId,
        workspaceId,
        before: { statusId: previousStatusId },
        after: { statusId },
        metadata: { boardId, number, commentId: id },
      });
    }
    return { ok: true, data: { id } };
  });
  // Closed between reading the ticket and writing: the database refuses, and it is the same answer.
  return work.catch((error: unknown) => {
    if (error instanceof Error && error.message.includes("the ticket is closed")) return closed;
    throw error;
  });
}

/** A comment the person can see, on a ticket they can see, with their role. */
async function visibleComment(tx: Tx, actor: Actor, id: string) {
  const comment = await tx.comment.findUnique({
    // An Administrator can read the deleted ones.
    where: { id, deletedAt: null },
    select: { id: true, body: true, internal: true, authorId: true, ticketId: true, workspaceId: true },
  });
  if (!comment) throw missing("comment", id);
  const ticket = await visibleTicket(tx, comment.ticketId);
  const { role } = await tx.user.findUniqueOrThrow({ where: { id: actor.id }, select: { role: true } });
  const { boardId, number } = ticket;
  const metadata = { ticketId: comment.ticketId, boardId, number };
  return { comment, ticket, role, metadata };
}

const forbidden = (comment: { id: string; workspaceId: string }) =>
  new AccessDeniedError({
    code: "FORBIDDEN",
    entityType: "comment",
    entityId: comment.id,
    workspaceId: comment.workspaceId,
  });

/** Only the author changes a comment's text. The entry keeps the one it replaces. */
export async function updateComment(actor: Actor, id: string, input: unknown): Promise<Result> {
  return withActor<Result>(actor, async (tx) => {
    const { comment, ticket, role, metadata } = await visibleComment(tx, actor, id);
    if (comment.authorId !== actor.id) throw forbidden(comment);
    const parsed = editSchema.safeParse(input);
    if (!parsed.success) return { ok: false, code: "INVALID_COMMENT" };
    if (ticket.board.workspace.archivedAt) return archived;
    const meanings = [ticket.status.meaning, ticket.parent?.status.meaning];
    if (role === "USER" && meanings.includes("CLOSED")) return closed;

    // Locked and read again, so the entry holds the text that is really replaced.
    await tx.$executeRaw`SELECT 1 FROM comment WHERE id = ${id} FOR UPDATE`;
    const before = await tx.comment.findUnique({ where: { id, deletedAt: null }, select: { body: true } });
    if (!before) throw missing("comment", id);
    const { body } = parsed.data;
    if (body === before.body) return { ok: true, data: { id } };

    await tx.comment.update({ where: { id }, data: { body, editedAt: new Date() } });
    await recordAudit(tx, actor, {
      action: "comment.updated",
      entityType: "comment",
      entityId: id,
      workspaceId: comment.workspaceId,
      before,
      after: { body },
      metadata,
    });
    return { ok: true, data: { id } };
  });
}

/** For Administrators. Hidden, never erased. */
export async function deleteComment(actor: Actor, id: string): Promise<Result> {
  return withActor<Result>(actor, async (tx) => {
    const { comment, ticket, role, metadata } = await visibleComment(tx, actor, id);
    if (role !== "ADMIN") throw forbidden(comment);
    if (ticket.board.workspace.archivedAt) return archived;

    // Someone else may have just done it.
    const { count } = await tx.comment.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } });
    if (count === 0) throw missing("comment", id);
    await recordAudit(tx, actor, {
      action: "comment.deleted",
      entityType: "comment",
      entityId: id,
      workspaceId: comment.workspaceId,
      before: { body: comment.body, internal: comment.internal },
      metadata,
    });
    return { ok: true, data: { id } };
  });
}

/** Back on its ticket, which therefore has to be there. */
export async function restoreComment(actor: Actor, id: string) {
  type Restored = { ok: true; data: { id: string } } | { ok: false; code: CommentRestoreFailure };
  return withActor<Restored>(actor, async (tx) => {
    await assertAdmin(tx, actor, "comment");
    const found = await tx.comment.findUnique({ where: { id }, select: { workspaceId: true } });
    if (!found) throw missing("comment", id);
    if (!(await lockCompany(tx, found.workspaceId))) return archived;

    const comment = await tx.comment.findUniqueOrThrow({
      where: { id },
      include: {
        ticket: {
          select: {
            number: true,
            boardId: true,
            deletedAt: true,
            board: { select: { deletedAt: true } },
            parent: { select: { deletedAt: true } },
          },
        },
      },
    });
    const { ticket, ticketId, workspaceId, body, internal } = comment;
    const done = { ok: true, data: { id } } as const;
    if (ticket.board.deletedAt) return { ok: false, code: "BOARD_DELETED" };
    if (ticket.deletedAt || ticket.parent?.deletedAt) return { ok: false, code: "PARENT_DELETED" };

    const { count } = await tx.comment.updateMany({
      where: { id, deletedAt: { not: null } },
      data: { deletedAt: null },
    });
    if (count === 0) return done;
    await recordAudit(tx, actor, {
      action: "comment.restored",
      entityType: "comment",
      entityId: id,
      workspaceId,
      before: { body, internal },
      metadata: { ticketId, boardId: ticket.boardId, number: ticket.number },
    });
    return done;
  });
}
