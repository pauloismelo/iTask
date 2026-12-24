// No "server-only" here: tests import this module.
import { z } from "zod";
import { COMMENT_MAX } from "@/lib/comment";
import { archived, missing } from "../boards/shared";
import { type Actor, recordAudit, type Tx, withActor } from "../db";
import { AccessDeniedError } from "../errors";
import { live } from "./work";

export type CommentFailure = "INVALID_COMMENT" | "CLOSED" | "ARCHIVED";
type Result = { ok: true; data: { id: string } } | { ok: false; code: CommentFailure };

const schema = z.strictObject({
  body: z.string().trim().min(1).max(COMMENT_MAX),
  internal: z.boolean().default(false),
});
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
