// No "server-only" here: tests import this module.
import { type Actor, withActor } from "../db";
import { assertAdmin } from "../permissions";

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
    const { timeZone } = await tx.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
      select: { timeZone: true },
    });
    return { timeZone, boards, groups, tickets };
  });
}
