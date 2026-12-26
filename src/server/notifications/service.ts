// No "server-only" here: tests import this module.
// Each person reads and marks only their own, which row-level security enforces. Marking is
// bookkeeping and is not audited: see docs/05-audit-log.md.
import { z } from "zod";
import { type NotificationItem, PAGE } from "@/lib/notifications";
import { type Actor, type Tx, withActor } from "../db";
import { live } from "../tickets/work";

/** A notification of a deleted ticket is hidden, also from those who may see the trash. */
const shown = (actor: Actor) => ({ userId: actor.id, ticket: live });

async function read(tx: Tx, actor: Actor, skip: number, take: number, ids?: bigint[]): Promise<NotificationItem[]> {
  const found = await tx.notification.findMany({
    where: { ...shown(actor), ...(ids && { id: { in: ids } }) },
    orderBy: { id: "desc" },
    skip,
    take,
    select: {
      id: true,
      kind: true,
      actorName: true,
      clock: true,
      statusId: true,
      createdAt: true,
      readAt: true,
      ticket: {
        select: {
          id: true,
          number: true,
          title: true,
          boardId: true,
          workspaceId: true,
          board: { select: { workspace: { select: { name: true, timeZone: true } } } },
        },
      },
    },
  });
  const statuses = await tx.boardStatus.findMany({
    where: { id: { in: found.flatMap((n) => (n.statusId ? [n.statusId] : [])) } },
    select: { id: true, name: true },
  });

  return found.map(({ ticket, ...n }) => ({
    id: String(n.id),
    kind: n.kind,
    actor: n.actorName,
    clock: n.clock,
    status: statuses.find((s) => s.id === n.statusId)?.name ?? null,
    number: ticket.number,
    title: ticket.title,
    company: ticket.board.workspace.name,
    timeZone: ticket.board.workspace.timeZone,
    href: `/w/${ticket.workspaceId}/b/${ticket.boardId}/t/${ticket.id}`,
    createdAt: n.createdAt.getTime(),
    read: n.readAt !== null,
  }));
}

export async function countUnread(actor: Actor) {
  return withActor(actor, (tx) => tx.notification.count({ where: { ...shown(actor), readAt: null } }));
}

export async function listRecent(actor: Actor, take: number) {
  return withActor(actor, (tx) => read(tx, actor, 0, take));
}

/** Those of these the person can still see, oldest first. */
export async function readForEmail(actor: Actor, ids: bigint[]) {
  return withActor(actor, async (tx) => (await read(tx, actor, 0, ids.length, ids)).reverse());
}

const pageNumber = z.coerce.number().int().min(1).max(10_000).catch(1);

/** One page of all of them, newest first. */
export async function listPage(actor: Actor, asked: unknown) {
  const page = pageNumber.parse(asked ?? 1);
  return withActor(actor, async (tx) => {
    // One more than the page, to know whether there are older ones.
    const items = await read(tx, actor, (page - 1) * PAGE, PAGE + 1);
    const unread = await tx.notification.count({ where: { ...shown(actor), readAt: null } });
    return { page, items: items.slice(0, PAGE), older: items.length > PAGE, unread };
  });
}

export async function countUnreadOn(actor: Actor, ticketId: string) {
  return withActor(actor, (tx) => tx.notification.count({ where: { userId: actor.id, ticketId, readAt: null } }));
}

const ticket = z.string().min(1).max(100);

async function mark(actor: Actor, where: { ticketId?: string }) {
  const { count } = await withActor(actor, (tx) =>
    tx.notification.updateMany({ where: { ...where, userId: actor.id, readAt: null }, data: { readAt: new Date() } }),
  );
  return { ok: true as const, data: { count } };
}

export async function markTicketRead(actor: Actor, ticketId: unknown) {
  const parsed = ticket.safeParse(ticketId);
  if (!parsed.success) return { ok: false as const, code: "INVALID_INPUT" as const };
  return mark(actor, { ticketId: parsed.data });
}

export async function markAllRead(actor: Actor) {
  return mark(actor, {});
}
