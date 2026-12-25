// No "server-only" here: tests import this module.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { extensionOf, FILE_MAX_BYTES, FILE_NAME_MAX, FILE_TYPES, FILES_MAX } from "@/lib/file";
import { recordDownload } from "../activity/service";
import { archived, missing } from "../boards/shared";
import { type Actor, recordAudit, type Tx, withActor, SNAPSHOT } from "../db";
import { storage } from "../storage";
import { live } from "../tickets/work";
import { contentMatches, HEAD_BYTES } from "./content";

export type UploadFailure = "INVALID_FILE_NAME" | "INVALID_FILE_TYPE" | "FILE_TOO_LARGE" | "CLOSED" | "ARCHIVED";
export type CheckFailure = "NOT_UPLOADED" | "INVALID_FILE";
type Upload =
  | { ok: true; data: { id: string; url: string; type: string } }
  | { ok: false; code: UploadFailure };
type Checked = { ok: true; data: { id: string } } | { ok: false; code: CheckFailure };

// Where bytes arrive, and where they are kept once checked: no upload link ever writes there.
const arriving = (key: string) => `uploads/${key}`;
const kept = (key: string) => `files/${key}`;

const target = z.strictObject({ boardId: z.string().max(100), ticketId: z.string().max(100).optional() });
const described = z.strictObject({
  // A name, not a path, and nothing a header or a screen would read as more than text.
  name: z.string().trim().min(1).max(FILE_NAME_MAX).regex(/^[^/\\\p{Cc}\p{Cf}]+$/u),
  size: z.number().int().positive(),
});

/**
 * A link to send one file to storage: for a comment on a ticket, or for a ticket being created on a
 * board. The record is bookkeeping until the file is attached, which is what gets audited.
 */
export async function requestUpload(actor: Actor, to: unknown, input: unknown): Promise<Upload> {
  const made = await withActor(actor, async (tx) => {
    const { boardId, ticketId } = target.parse(to);
    const board = await tx.board.findUnique({
      where: { id: boardId, deletedAt: null },
      select: { workspaceId: true, workspace: { select: { archivedAt: true } } },
    });
    if (!board) throw missing("board", boardId);
    const ticket = ticketId ? await visible(tx, ticketId, boardId) : null;

    const parsed = described.safeParse(input);
    if (!parsed.success) return { ok: false, code: "INVALID_FILE_NAME" } as const;
    const { name, size } = parsed.data;
    const extension = extensionOf(name);
    if (!extension) return { ok: false, code: "INVALID_FILE_TYPE" } as const;
    if (size > FILE_MAX_BYTES) return { ok: false, code: "FILE_TOO_LARGE" } as const;
    if (board.workspace.archivedAt) return archived;
    if (ticket) {
      const { role } = await tx.user.findUniqueOrThrow({ where: { id: actor.id }, select: { role: true } });
      const meanings = [ticket.status.meaning, ticket.parent?.status.meaning];
      if (role === "USER" && meanings.includes("CLOSED")) return { ok: false, code: "CLOSED" } as const;
    }

    const storageKey = randomUUID();
    const type: string = FILE_TYPES[extension];
    const { workspaceId } = board;
    const file = await tx.file.create({
      data: { workspaceId, boardId, ticketId, uploaderId: actor.id, name, size, contentType: type, storageKey },
      select: { id: true },
    });
    return { ok: true, data: { id: file.id, storageKey, size, type } } as const;
  });
  if (!made.ok) return made;

  const { id, storageKey, size, type } = made.data;
  return { ok: true, data: { id, type, url: await storage.uploadUrl(arriving(storageKey), { size, type }) } };
}

async function visible(tx: Tx, ticketId: string, boardId: string) {
  const status = { select: { meaning: true } } as const;
  const ticket = await tx.ticket.findUnique({
    where: { id: ticketId, boardId, ...live },
    select: { status, parent: { select: { status } } },
  });
  if (!ticket) throw missing("ticket", ticketId);
  return ticket;
}

/** An upload of this person's that is not attached yet. */
async function pending(tx: Tx, actor: Actor, id: string) {
  const file = await tx.file.findUnique({
    where: { id, uploaderId: actor.id, readyAt: null, deletedAt: null },
    select: { name: true, size: true, storageKey: true, checkedAt: true },
  });
  if (!file) throw missing("file", id);
  return file;
}

/**
 * Looks at what arrived: it must have the announced size and be of the type its name claims. It is
 * moved first and checked where it ends up, so nothing sent afterwards can replace what was checked.
 * Call before the transaction that attaches it.
 */
export async function checkUpload(actor: Actor, id: string): Promise<Checked> {
  const file = await withActor(actor, (tx) => pending(tx, actor, id));
  const done = { ok: true, data: { id } } as const;
  if (file.checkedAt) return done;

  const key = kept(file.storageKey);
  await storage.move(arriving(file.storageKey), key);
  const size = await storage.size(key);
  if (size === null) return { ok: false, code: "NOT_UPLOADED" };
  const extension = extensionOf(file.name)!;
  if (size !== file.size || !contentMatches(extension, await storage.start(key, HEAD_BYTES))) {
    await storage.remove(key);
    return { ok: false, code: "INVALID_FILE" };
  }
  await withActor(actor, (tx) => tx.file.updateMany({ where: { id, readyAt: null }, data: { checkedAt: new Date() } }));
  return done;
}

/** Checks each of these before they are attached; the first that fails is the answer. */
export async function checkUploads(actor: Actor, ids: string[]) {
  for (const id of ids) {
    const result = await checkUpload(actor, id);
    if (!result.ok) return result;
  }
  return null;
}

// A deleted comment or a removed column takes its files with it, also from an Administrator who can
// still read them.
export const onTicketStill = {
  readyAt: { not: null },
  deletedAt: null,
  AND: [
    { OR: [{ commentId: null }, { comment: { deletedAt: null } }] },
    { OR: [{ columnId: null }, { column: { deletedAt: null } }] },
  ],
};

/** The files of a ticket or subitem that this person can see. */
export async function listFiles(actor: Actor, ticketId: string) {
  return withActor(actor, async (tx) => {
    if (!(await tx.ticket.count({ where: { id: ticketId, ...live } }))) throw missing("ticket", ticketId);
    return tx.file.findMany({
      where: { ticketId, ...onTicketStill },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, name: true, size: true, commentId: true },
    });
  }, SNAPSHOT);
}

/**
 * Attaches checked uploads to a ticket, to one of the person's comments on it or to one of its File
 * columns, in the transaction that writes those. The database refuses anything else.
 */
export async function attachFiles(
  tx: Tx,
  actor: Actor,
  ids: string[],
  to: { ticketId: string; commentId?: string; columnId?: string },
) {
  if (ids.length > FILES_MAX || new Set(ids).size !== ids.length) throw new Error("too many files");
  if (ids.length === 0) return;
  const ticket = await tx.ticket.findUniqueOrThrow({
    where: { id: to.ticketId },
    select: { boardId: true, number: true, workspaceId: true },
  });
  for (const id of ids) {
    const { name, size, checkedAt } = await pending(tx, actor, id);
    if (!checkedAt) throw new Error("the upload was not checked");
    const { count } = await tx.file.updateMany({
      where: { id, readyAt: null, boardId: ticket.boardId },
      data: { ...to, readyAt: new Date() },
    });
    if (count !== 1) throw missing("file", id);
    await recordAudit(tx, actor, {
      action: "file.uploaded",
      entityType: "file",
      entityId: id,
      workspaceId: ticket.workspaceId,
      after: { name, size },
      metadata: { ...to, boardId: ticket.boardId, number: ticket.number },
    });
  }
}

/** A link to download an attached file, for whoever can see it. Asking is recorded. */
export async function downloadFile(actor: Actor, id: string) {
  const file = await withActor(actor, async (tx) => {
    const found = await tx.file.findUnique({
      where: { id, ticket: live, ...onTicketStill },
      select: { name: true, storageKey: true, workspaceId: true },
    });
    if (!found) throw missing("file", id);
    return found;
  });
  const url = await storage.downloadUrl(kept(file.storageKey), file.name);
  await recordDownload(actor, { workspaceId: file.workspaceId, fileId: id });
  return { url };
}
