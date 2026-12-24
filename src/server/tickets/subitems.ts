// No "server-only" here: tests import this module.
import { z } from "zod";
import { PRIORITIES, TITLE_MAX } from "@/lib/ticket";
import { missing } from "../boards/shared";
import { type Actor, recordAudit, type Tx } from "../db";
import { onTicket } from "./work";

const schema = z.strictObject({
  title: z.string().trim().min(1).max(TITLE_MAX),
  priority: z.enum(PRIORITIES).default("MEDIUM"),
});

/** The subitems of a ticket, or of every ticket of a board, oldest first. */
export function readSubitems(tx: Tx, where: { parentId?: string; boardId?: string }) {
  return tx.ticket.findMany({
    where: { boardId: where.boardId, parentId: where.parentId ?? { not: null }, deletedAt: null },
    orderBy: { number: "asc" },
    select: {
      id: true,
      parentId: true,
      number: true,
      title: true,
      priority: true,
      statusId: true,
      requester: { select: { id: true, name: true } },
      assignee: { select: { id: true, name: true } },
      createdAt: true,
    },
  });
}

/** Technicals and Administrators add them, one level deep. They start as New, with no assignee. */
export async function createSubitem(actor: Actor, parentId: string, input: unknown) {
  // The ticket stays locked, so it cannot move to another group meanwhile.
  return onTicket(actor, parentId, "staff", async (tx, parent) => {
    if (parent.parentId) throw missing("ticket", parent.id);
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { ok: false, code: "INVALID_INPUT" };

    const { workspaceId, boardId, groupId } = parent;
    const [{ statusId }] = await tx.$queryRaw<{ statusId: string }[]>`
      SELECT app.first_status(${boardId}, 'NEW'::"StatusMeaning") AS "statusId"`;
    const data = { ...parsed.data, groupId, statusId };
    const { id, number } = await tx.ticket.create({
      data: { ...data, workspaceId, boardId, parentId, requesterId: actor.id },
      select: { id: true, number: true },
    });
    await recordAudit(tx, actor, {
      action: "ticket.created",
      entityType: "ticket",
      entityId: id,
      workspaceId,
      after: { number, ...data },
      metadata: { boardId, parentId },
    });
    return { ok: true, data: { id } };
  });
}
