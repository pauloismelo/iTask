// No "server-only" here: tests import this module.
import { z } from "zod";
import { COMMENT_MAX } from "@/lib/comment";
import { FILES_MAX } from "@/lib/file";
import { hasMention } from "@/lib/mentions";
import { archived, lockCompany, missing } from "../boards/shared";
import { type Actor, recordAudit, type Tx, withActor, SNAPSHOT } from "../db";
import { AccessDeniedError } from "../errors";
import { attachFiles, type CheckFailure, checkUploads } from "../files/service";
import { assertAdmin } from "../permissions";
import { type Mentionable, mentionable } from "./mentions";
import { live } from "./work";

export type CommentFailure = "INVALID_COMMENT" | "INVALID_MENTION" | "CLOSED" | "ARCHIVED" | CheckFailure;
export type CommentRestoreFailure = "BOARD_DELETED" | "PARENT_DELETED" | "ARCHIVED";
type Result = { ok: true; data: { id: string } } | { ok: false; code: CommentFailure };

const text = z.string().trim().max(COMMENT_MAX);
const mentioned = z.array(z.string().max(100)).max(50).default([]);
// A comment is text, files or both.
const schema = z
  .strictObject({
    body: text.default(""),
    internal: z.boolean().default(false),
    mentions: mentioned,
    files: z.array(z.string().min(1).max(100)).max(FILES_MAX).default([]),
  })
  .refine(({ body, files }) => (body || files.length) && new Set(files).size === files.length);
const editSchema = z.strictObject({ body: text, mentions: mentioned });
const closed = { ok: false, code: "CLOSED" } as const;
const invalidMention = { ok: false, code: "INVALID_MENTION" } as const;

/** Those asked for whose name is in the text; nothing if one of them may not be named. */
function named(body: string, asked: string[], people: { id: string; name: string }[]) {
  const names = new Map(people.map((person) => [person.id, person.name]));
  const ids = [...new Set(asked)];
  if (ids.some((id) => !names.has(id))) return undefined;
  return ids.filter((id) => hasMention(body, names.get(id)!)).sort();
}

/** A ticket or subitem the person can see. Missing and forbidden look the same. */
async function visibleTicket(tx: Tx, id: string) {
  const status = { select: { meaning: true } } as const;
  const ticket = await tx.ticket.findUnique({
    where: { id, ...live },
    select: {
      id: true,
      parentId: true,
      requesterId: true,
      assigneeId: true,
      workspaceId: true,
      boardId: true,
      number: true,
      status,
      parent: { select: { status, requesterId: true, assigneeId: true } },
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
    const comments = await tx.comment.findMany({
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
        mentions: { select: { user: { select: { id: true, name: true } } } },
        files: {
          where: { readyAt: { not: null }, deletedAt: null },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: { id: true, name: true, size: true },
        },
      },
    });
    return comments.map((c) => ({ ...c, mentions: c.mentions.map((m) => m.user) }));
  }, SNAPSHOT);
}

/** Who the person may mention here. Nobody where they cannot write. */
export async function listMentionable(actor: Actor, ticketId: string): Promise<Mentionable[]> {
  return withActor(actor, async (tx) => {
    const ticket = await visibleTicket(tx, ticketId);
    const { role } = await tx.user.findUniqueOrThrow({ where: { id: actor.id }, select: { role: true } });
    const meanings = [ticket.status.meaning, ticket.parent?.status.meaning];
    if (ticket.board.workspace.archivedAt || (role === "USER" && meanings.includes("CLOSED"))) return [];
    return mentionable(tx, actor.id, role, ticket);
  }, SNAPSHOT);
}

export async function createComment(actor: Actor, ticketId: string, input: unknown): Promise<Result> {
  const parsed = schema.safeParse(input);
  // Storage is looked at before the transaction, which should not wait on it.
  const failed = parsed.success ? await checkUploads(actor, parsed.data.files) : null;
  if (failed) return failed;

  const work = withActor<Result>(actor, async (tx) => {
    const ticket = await visibleTicket(tx, ticketId);
    if (!parsed.success) return { ok: false, code: "INVALID_COMMENT" };
    const { body, internal, mentions: asked, files } = parsed.data;
    const { workspaceId, boardId, number } = ticket;
    const { role } = await tx.user.findUniqueOrThrow({ where: { id: actor.id }, select: { role: true } });
    if (role === "USER" && internal) {
      throw new AccessDeniedError({ code: "FORBIDDEN", entityType: "ticket", entityId: ticketId, workspaceId });
    }
    if (ticket.board.workspace.archivedAt) return archived;
    const meanings = [ticket.status.meaning, ticket.parent?.status.meaning];
    if (role === "USER" && meanings.includes("CLOSED")) return closed;
    const offered = asked.length ? await mentionable(tx, actor.id, role, ticket) : [];
    const mentions = named(body, asked, internal ? offered.filter((person) => person.staff) : offered);
    if (!mentions) return invalidMention;

    // The database may move the ticket, and says from where.
    const { id, previousStatusId } = await tx.comment.create({
      data: { workspaceId, ticketId, authorId: actor.id, body, internal },
      select: { id: true, previousStatusId: true },
    });
    if (mentions.length) {
      await tx.commentMention.createMany({
        data: mentions.map((userId) => ({ commentId: id, userId, workspaceId })),
      });
    }
    await recordAudit(tx, actor, {
      action: "comment.created",
      entityType: "comment",
      entityId: id,
      workspaceId,
      after: { body, internal, ...(mentions.length && { mentions }) },
      metadata: { ticketId, boardId, number },
    });
    await attachFiles(tx, actor, files, { ticketId, commentId: id });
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
    const current = await tx.comment.findUnique({
      where: { id, deletedAt: null },
      select: {
        body: true,
        mentions: { select: { userId: true, user: { select: { id: true, name: true } } } },
        files: { where: { deletedAt: null }, select: { id: true } },
      },
    });
    if (!current) throw missing("comment", id);
    const { body, mentions: asked } = parsed.data;
    if (!body && current.files.length === 0) return { ok: false, code: "INVALID_COMMENT" };

    // Someone already mentioned stays allowed; only a new one is checked.
    const offered = asked.length ? await mentionable(tx, actor.id, role, ticket, id) : [];
    const allowed = comment.internal ? offered.filter((person) => person.staff) : offered;
    const mentions = named(body, asked, [...allowed, ...current.mentions.map((m) => m.user)]);
    if (!mentions) return invalidMention;
    const held = current.mentions.map((m) => m.userId).sort();
    const added = mentions.filter((userId) => !held.includes(userId));
    const removed = held.filter((userId) => !mentions.includes(userId));
    if (body === current.body && !added.length && !removed.length) return { ok: true, data: { id } };

    await tx.comment.update({ where: { id }, data: { body, editedAt: new Date() } });
    if (removed.length) await tx.commentMention.deleteMany({ where: { commentId: id, userId: { in: removed } } });
    if (added.length) {
      const { workspaceId } = comment;
      await tx.commentMention.createMany({ data: added.map((userId) => ({ commentId: id, userId, workspaceId })) });
    }
    const anyMention = held.length + mentions.length > 0;
    await recordAudit(tx, actor, {
      action: "comment.updated",
      entityType: "comment",
      entityId: id,
      workspaceId: comment.workspaceId,
      before: { body: current.body, ...(anyMention && { mentions: held }) },
      after: { body, ...(anyMention && { mentions }) },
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
