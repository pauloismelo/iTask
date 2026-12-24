// No "server-only" here: tests import this module.
import { type Actor, withActor } from "../db";
import { assertAdmin } from "../permissions";
import { live } from "../tickets/work";

const newest = [{ deletedAt: "desc" }, { id: "asc" }] as const;

/**
 * What an Administrator can restore in a company. Something that would come back with its board or
 * its ticket is not listed: restore that one.
 */
export async function listTrash(actor: Actor, workspaceId: string) {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "workspace");
    const board = { select: { name: true } } as const;
    const boards = await tx.board.findMany({
      where: { workspaceId, deletedAt: { not: null } },
      orderBy: [...newest],
      select: { id: true, name: true, deletedAt: true },
    });
    const groups = await tx.boardGroup.findMany({
      where: { workspaceId, deletedAt: { not: null }, board: { deletedAt: null } },
      orderBy: [...newest],
      select: { id: true, name: true, deletedAt: true, board },
    });
    const tickets = await tx.ticket.findMany({
      where: {
        workspaceId,
        deletedAt: { not: null },
        board: { deletedAt: null },
        OR: [{ parentId: null }, { parent: { deletedAt: null } }],
      },
      orderBy: [...newest],
      select: { id: true, number: true, title: true, parentId: true, deletedAt: true, board },
    });
    const comments = await tx.comment.findMany({
      where: { workspaceId, deletedAt: { not: null }, ticket: live },
      orderBy: [...newest],
      select: {
        id: true,
        body: true,
        internal: true,
        deletedAt: true,
        author: { select: { name: true } },
        ticket: { select: { number: true } },
      },
    });
    // Not those of a deleted comment, which come back with it, nor of a removed column.
    const files = await tx.file.findMany({
      where: {
        workspaceId,
        deletedAt: { not: null },
        readyAt: { not: null },
        ticket: live,
        AND: [
          { OR: [{ commentId: null }, { comment: { deletedAt: null } }] },
          { OR: [{ columnId: null }, { column: { deletedAt: null } }] },
        ],
      },
      orderBy: [...newest],
      select: {
        id: true,
        name: true,
        deletedAt: true,
        uploader: { select: { name: true } },
        ticket: { select: { number: true } },
      },
    });
    const { timeZone } = await tx.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
      select: { timeZone: true },
    });
    return { timeZone, boards, groups, tickets, comments, files };
  });
}
