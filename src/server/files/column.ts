// No "server-only" here: tests import this module.
import { z } from "zod";
import { FILES_MAX } from "@/lib/file";
import { missing } from "../boards/shared";
import { type Actor, recordAudit, withActor } from "../db";
import { live, onTicket } from "../tickets/work";
import { attachFiles, checkUploads } from "./service";

const added = z.strictObject({ files: z.array(z.string().max(100)).min(1).max(FILES_MAX) });
const invalid = { ok: false, code: "INVALID_INPUT" } as const;

/** Adds uploaded files to a File column of a ticket. Staff only, as for any value. */
export async function addColumnFiles(actor: Actor, ticketId: string, columnId: string, input: unknown) {
  const parsed = added.safeParse(input);
  if (!parsed.success) return invalid;
  const { files } = parsed.data;
  const refused = await checkUploads(actor, files);
  if (refused) return refused;

  return onTicket(actor, ticketId, "staff", async (tx, ticket) => {
    // Custom columns are of tickets, not of their subitems.
    if (ticket.parentId) return invalid;
    const where = { id: columnId, boardId: ticket.boardId, type: "FILE", deletedAt: null } as const;
    if (!(await tx.boardColumn.count({ where }))) return { ok: false, code: "INVALID_COLUMN" };
    // The ticket is locked, so no one else adds between the count and the change.
    const held = await tx.file.count({ where: { ticketId, columnId, deletedAt: null } });
    if (held + files.length > FILES_MAX) return { ok: false, code: "TOO_MANY_FILES" };

    await attachFiles(tx, actor, files, { ticketId, columnId });
    await tx.ticket.update({ where: { id: ticketId }, data: { updatedAt: new Date() } });
    return { ok: true, data: { id: ticketId } };
  });
}

/** Takes a file out of a File column. It is kept, and an Administrator can restore it. */
export async function removeColumnFile(actor: Actor, fileId: string) {
  const where = {
    id: fileId,
    ticket: live,
    column: { deletedAt: null },
    readyAt: { not: null },
    deletedAt: null,
  };
  const found = await withActor(actor, async (tx) => {
    const file = await tx.file.findUnique({ where, select: { ticketId: true } });
    if (!file) throw missing("file", fileId);
    return file;
  });

  return onTicket(actor, found.ticketId!, "staff", async (tx, ticket) => {
    // Read again, now that the ticket is locked.
    const file = await tx.file.findUnique({ where, select: { name: true, size: true, columnId: true } });
    if (!file) throw missing("file", fileId);
    const [{ done }] = await tx.$queryRaw<{ done: boolean }[]>`SELECT app.remove_column_file(${fileId}) AS done`;
    if (!done) throw missing("file", fileId);

    const { name, size, columnId } = file;
    await tx.ticket.update({ where: { id: ticket.id }, data: { updatedAt: new Date() } });
    await recordAudit(tx, actor, {
      action: "file.deleted",
      entityType: "file",
      entityId: fileId,
      workspaceId: ticket.workspaceId,
      before: { name, size },
      metadata: { ticketId: ticket.id, columnId, boardId: ticket.boardId, number: ticket.number },
    });
    return { ok: true, data: { id: ticket.id } };
  });
}
