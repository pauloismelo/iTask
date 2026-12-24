// No "server-only" here: tests import this module.
import { FILES_MAX } from "@/lib/file";
import { archived, lockCompany, missing } from "../boards/shared";
import type { AuditAction } from "../audit-actions";
import { type Actor, recordAudit, type Tx, withActor } from "../db";
import { assertAdmin } from "../permissions";
import { onTicket } from "../tickets/work";
import { onTicketStill } from "./service";

export type FileRestoreFailure =
  | "BOARD_DELETED"
  | "PARENT_DELETED"
  | "COMMENT_DELETED"
  | "COLUMN_DELETED"
  | "TOO_MANY_FILES"
  | "ARCHIVED";
type Restored = { ok: true; data: { id: string } } | { ok: false; code: FileRestoreFailure };

type File = {
  id: string;
  name: string;
  size: number;
  columnId: string | null;
  ticket: { id: string; number: number; boardId: string; workspaceId: string };
};

const record = (tx: Tx, actor: Actor, file: File, action: AuditAction) =>
  recordAudit(tx, actor, {
    action,
    entityType: "file",
    entityId: file.id,
    workspaceId: file.ticket.workspaceId,
    before: { name: file.name, size: file.size },
    metadata: {
      ticketId: file.ticket.id,
      columnId: file.columnId ?? undefined,
      boardId: file.ticket.boardId,
      number: file.ticket.number,
    },
  });

/** Hidden, never erased. Administrators only, wherever the file was attached. */
export async function deleteFile(actor: Actor, id: string) {
  const where = { id, ...onTicketStill };
  const found = await withActor(actor, async (tx) => {
    const file = await tx.file.findUnique({ where, select: { ticketId: true } });
    if (!file) throw missing("file", id);
    return file;
  });

  return onTicket(actor, found.ticketId!, "admin", async (tx, ticket) => {
    // Read again, now that the ticket is locked.
    const file = await tx.file.findUnique({ where, select: { name: true, size: true, columnId: true } });
    if (!file) throw missing("file", id);
    await tx.file.update({ where: { id }, data: { deletedAt: new Date() } });
    if (file.columnId) await tx.ticket.update({ where: { id: ticket.id }, data: { updatedAt: new Date() } });
    await record(tx, actor, { id, ...file, ticket }, "file.deleted");
    return { ok: true, data: { id: ticket.id } };
  });
}

/** Back where it was, which therefore has to be there and have room for it. */
export async function restoreFile(actor: Actor, id: string) {
  return withActor<Restored>(actor, async (tx) => {
    await assertAdmin(tx, actor, "file");
    const found = await tx.file.findUnique({ where: { id }, select: { workspaceId: true, ticketId: true } });
    if (!found?.ticketId) throw missing("file", id);
    if (!(await lockCompany(tx, found.workspaceId))) return archived;
    // Adding to a column takes this lock, so the count below holds.
    await tx.$executeRaw`SELECT 1 FROM ticket WHERE id = ${found.ticketId} FOR UPDATE`;

    const file = await tx.file.findUnique({
      where: { id, readyAt: { not: null } },
      select: {
        name: true,
        size: true,
        columnId: true,
        deletedAt: true,
        comment: { select: { deletedAt: true } },
        column: { select: { deletedAt: true } },
        ticket: {
          select: {
            id: true,
            number: true,
            boardId: true,
            workspaceId: true,
            deletedAt: true,
            board: { select: { deletedAt: true } },
            parent: { select: { deletedAt: true } },
          },
        },
      },
    });
    if (!file) throw missing("file", id);
    const { columnId, comment, column } = file;
    const ticket = file.ticket!;
    const done = { ok: true, data: { id } } as const;
    if (!file.deletedAt) return done;
    if (ticket.board.deletedAt) return { ok: false, code: "BOARD_DELETED" };
    if (ticket.deletedAt || ticket.parent?.deletedAt) return { ok: false, code: "PARENT_DELETED" };
    if (comment?.deletedAt) return { ok: false, code: "COMMENT_DELETED" };
    if (column?.deletedAt) return { ok: false, code: "COLUMN_DELETED" };
    if (columnId) {
      const held = await tx.file.count({ where: { ticketId: ticket.id, columnId, deletedAt: null } });
      if (held >= FILES_MAX) return { ok: false, code: "TOO_MANY_FILES" };
      await tx.ticket.update({ where: { id: ticket.id }, data: { updatedAt: new Date() } });
    }
    await tx.file.update({ where: { id }, data: { deletedAt: null } });
    await record(tx, actor, { id, ...file, ticket }, "file.restored");
    return done;
  });
}
