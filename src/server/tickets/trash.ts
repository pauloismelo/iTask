// No "server-only" here: tests import this module.
import { archived, lockCompany, missing } from "../boards/shared";
import { type Actor, recordAudit, type Tx, withActor } from "../db";
import { assertAdmin } from "../permissions";
import { onTicket } from "./work";

export type RestoreFailure = "BOARD_DELETED" | "GROUP_DELETED" | "PARENT_DELETED" | "ARCHIVED";
type Result = { ok: true; data: { id: string } } | { ok: false; code: RestoreFailure };

type Ticket = { id: string; number: number; title: string; boardId: string; workspaceId: string };

const record = (tx: Tx, actor: Actor, ticket: Ticket, action: "ticket.deleted" | "ticket.restored") =>
  recordAudit(tx, actor, {
    action,
    entityType: "ticket",
    entityId: ticket.id,
    workspaceId: ticket.workspaceId,
    before: { title: ticket.title },
    metadata: { boardId: ticket.boardId, number: ticket.number },
  });

/** Hidden, never erased. A ticket's subitems are hidden with it. */
export async function deleteTicket(actor: Actor, id: string) {
  return onTicket(actor, id, "admin", async (tx, ticket) => {
    await tx.ticket.update({ where: { id }, data: { deletedAt: new Date() } });
    await record(tx, actor, ticket, "ticket.deleted");
    return { ok: true, data: { id } };
  });
}

/** Back where it was, which therefore has to be there. */
export async function restoreTicket(actor: Actor, id: string): Promise<Result> {
  return withActor(actor, async (tx): Promise<Result> => {
    await assertAdmin(tx, actor, "ticket");
    const found = await tx.ticket.findUnique({ where: { id }, select: { workspaceId: true } });
    if (!found) throw missing("ticket", id);
    // Deleting a board or a group takes this lock too.
    if (!(await lockCompany(tx, found.workspaceId))) return archived;

    const ticket = await tx.ticket.findUniqueOrThrow({
      where: { id },
      include: {
        board: { select: { deletedAt: true } },
        group: { select: { deletedAt: true } },
        parent: { select: { deletedAt: true } },
      },
    });
    const done = { ok: true, data: { id } } as const;
    if (!ticket.deletedAt) return done;
    if (ticket.board.deletedAt) return { ok: false, code: "BOARD_DELETED" };
    if (ticket.parent?.deletedAt) return { ok: false, code: "PARENT_DELETED" };
    if (ticket.group.deletedAt) return { ok: false, code: "GROUP_DELETED" };

    await tx.ticket.update({ where: { id }, data: { deletedAt: null } });
    await record(tx, actor, ticket, "ticket.restored");
    return done;
  });
}
