// No "server-only" here: tests import this module.
import { z } from "zod";
import { BOARD_COLORS, MEANINGS } from "@/lib/board-colors";
import { type Actor, recordAudit, type Tx, withActor } from "../db";
import { assertAdmin } from "../permissions";
import { liveColumns } from "./columns";
import { archived, type Direction, directionSchema, inOrder, lockBoard, missing, reorder } from "./shared";

export type SettingsFailure = "INVALID_INPUT" | "LAST_GROUP" | "LAST_OF_MEANING" | "NEEDS_TARGET" | "ARCHIVED";
type Result = { ok: true; data: { id: string } } | { ok: false; code: SettingsFailure };

const name = z.string().trim().min(1).max(60);
const color = z.enum(BOARD_COLORS);
const groupSchema = z.object({ name, color });
const statusSchema = z.object({ name, color, meaning: z.enum(MEANINGS) });

const invalid = { ok: false, code: "INVALID_INPUT" } as const;
const needsTarget = { ok: false, code: "NEEDS_TARGET" } as const;
const done = (id: string) => ({ ok: true, data: { id } }) as const;

const liveGroups = (tx: Tx, boardId: string) =>
  tx.boardGroup.findMany({ where: { boardId, deletedAt: null }, orderBy: [...inOrder] });
const statusesOf = (tx: Tx, boardId: string) => tx.boardStatus.findMany({ where: { boardId }, orderBy: [...inOrder] });

async function lockGroup(tx: Tx, id: string) {
  const found = await tx.boardGroup.findUnique({ where: { id }, select: { boardId: true } });
  if (!found) throw missing("group", id);
  const { board, open } = await lockBoard(tx, found.boardId);
  const group = await tx.boardGroup.findUnique({ where: { id, deletedAt: null } });
  if (!group) throw missing("group", id);
  return { board, group, open };
}

async function lockStatus(tx: Tx, id: string) {
  const found = await tx.boardStatus.findUnique({ where: { id }, select: { boardId: true } });
  if (!found) throw missing("status", id);
  const { board, open } = await lockBoard(tx, found.boardId);
  const status = await tx.boardStatus.findUnique({ where: { id } });
  if (!status) throw missing("status", id);
  return { board, status, open };
}

const changedFields = <T extends Record<string, unknown>>(before: Record<string, unknown>, after: T) =>
  (Object.keys(after) as (keyof T & string)[]).filter((field) => before[field] !== after[field]);

export async function createGroup(actor: Actor, boardId: string, input: unknown): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "group");
    const parsed = groupSchema.safeParse(input);
    if (!parsed.success) return invalid;
    const { board, open } = await lockBoard(tx, boardId);
    if (!open) return archived;

    const { _max } = await tx.boardGroup.aggregate({ where: { boardId }, _max: { position: true } });
    const { id } = await tx.boardGroup.create({
      data: { ...parsed.data, boardId, workspaceId: board.workspaceId, position: (_max.position ?? -1) + 1 },
    });
    await recordAudit(tx, actor, {
      action: "group.created",
      entityType: "group",
      entityId: id,
      workspaceId: board.workspaceId,
      after: parsed.data,
      metadata: { boardId },
    });
    return done(id);
  });
}

export async function updateGroup(actor: Actor, id: string, input: unknown): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "group");
    const parsed = groupSchema.safeParse(input);
    if (!parsed.success) return invalid;
    const { group, open } = await lockGroup(tx, id);
    if (!open) return archived;
    const changed = changedFields(group, parsed.data);
    if (changed.length === 0) return done(id);

    await tx.boardGroup.update({ where: { id }, data: parsed.data });
    await recordAudit(tx, actor, {
      action: "group.updated",
      entityType: "group",
      entityId: id,
      workspaceId: group.workspaceId,
      before: Object.fromEntries(changed.map((field) => [field, group[field]])),
      after: { name: parsed.data.name, ...Object.fromEntries(changed.map((field) => [field, parsed.data[field]])) },
      metadata: { boardId: group.boardId },
    });
    return done(id);
  });
}

export async function moveGroup(actor: Actor, id: string, direction: Direction): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "group");
    const { group, open } = await lockGroup(tx, id);
    if (!open) return archived;
    const ids = (await liveGroups(tx, group.boardId)).map((g) => g.id);
    const moved = reorder(ids, id, directionSchema.parse(direction));
    if (!moved) return done(id);

    for (const [position, groupId] of moved.next.entries()) {
      await tx.boardGroup.update({ where: { id: groupId }, data: { position } });
    }
    await recordAudit(tx, actor, {
      action: "group.updated",
      entityType: "group",
      entityId: id,
      workspaceId: group.workspaceId,
      before: { position: moved.from },
      after: { name: group.name, position: moved.to },
      metadata: { boardId: group.boardId },
    });
    return done(id);
  });
}

/** Hidden, never erased. Its tickets go to another group first. */
export async function deleteGroup(actor: Actor, id: string, targetId?: string): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "group");
    const { group, open } = await lockGroup(tx, id);
    if (!open) return archived;
    const others = (await liveGroups(tx, group.boardId)).filter((g) => g.id !== id);
    if (others.length === 0) return { ok: false, code: "LAST_GROUP" };

    // Held before reading, so a ticket being created in this group is finished and counted.
    await tx.$executeRaw`SELECT 1 FROM board_group WHERE id = ${id} FOR UPDATE`;
    // Subitems follow their ticket, so only tickets are moved. Deleted ones too: they may be restored.
    const tickets = await tx.ticket.findMany({ where: { groupId: id, parentId: null }, select: { id: true } });
    const ticketIds = tickets.map((t) => t.id);
    if (ticketIds.length > 0) {
      if (!others.some((g) => g.id === targetId)) return needsTarget;
      await tx.ticket.updateMany({ where: { id: { in: ticketIds } }, data: { groupId: targetId } });
    }
    await tx.boardGroup.update({ where: { id }, data: { deletedAt: new Date() } });
    await recordAudit(tx, actor, {
      action: "group.deleted",
      entityType: "group",
      entityId: id,
      workspaceId: group.workspaceId,
      before: { name: group.name },
      metadata: { boardId: group.boardId, ...(ticketIds.length > 0 && { movedTo: targetId, ticketIds }) },
    });
    return done(id);
  });
}

/** Empty, and after the others: its tickets were moved when it was deleted. */
export async function restoreGroup(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "group");
    const found = await tx.boardGroup.findUnique({ where: { id }, select: { boardId: true } });
    if (!found) throw missing("group", id);
    const { open } = await lockBoard(tx, found.boardId);
    if (!open) return archived;
    const group = await tx.boardGroup.findUniqueOrThrow({ where: { id } });
    if (!group.deletedAt) return done(id);

    const { _max } = await tx.boardGroup.aggregate({ where: { boardId: group.boardId }, _max: { position: true } });
    const position = (_max.position ?? -1) + 1;
    await tx.boardGroup.update({ where: { id }, data: { deletedAt: null, position } });
    await recordAudit(tx, actor, {
      action: "group.restored",
      entityType: "group",
      entityId: id,
      workspaceId: group.workspaceId,
      after: { name: group.name },
      metadata: { boardId: group.boardId },
    });
    return done(id);
  });
}

export async function createStatus(actor: Actor, boardId: string, input: unknown): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "status");
    const parsed = statusSchema.safeParse(input);
    if (!parsed.success) return invalid;
    const { board, open } = await lockBoard(tx, boardId);
    if (!open) return archived;

    const { _max } = await tx.boardStatus.aggregate({ where: { boardId }, _max: { position: true } });
    const { id } = await tx.boardStatus.create({
      data: { ...parsed.data, boardId, workspaceId: board.workspaceId, position: (_max.position ?? -1) + 1 },
    });
    await recordAudit(tx, actor, {
      action: "status.created",
      entityType: "status",
      entityId: id,
      workspaceId: board.workspaceId,
      after: parsed.data,
      metadata: { boardId },
    });
    return done(id);
  });
}

/** True when no other status of the board has this meaning. */
async function isLastOfMeaning(tx: Tx, status: { id: string; boardId: string; meaning: (typeof MEANINGS)[number] }) {
  const { id, boardId, meaning } = status;
  return (await tx.boardStatus.count({ where: { boardId, meaning, id: { not: id } } })) === 0;
}

export async function updateStatus(actor: Actor, id: string, input: unknown): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "status");
    const parsed = statusSchema.safeParse(input);
    if (!parsed.success) return invalid;
    const { status, open } = await lockStatus(tx, id);
    if (!open) return archived;
    const changed = changedFields(status, parsed.data);
    if (changed.length === 0) return done(id);
    if (changed.includes("meaning") && (await isLastOfMeaning(tx, status))) {
      return { ok: false, code: "LAST_OF_MEANING" };
    }

    await tx.boardStatus.update({ where: { id }, data: parsed.data });
    await recordAudit(tx, actor, {
      action: "status.updated",
      entityType: "status",
      entityId: id,
      workspaceId: status.workspaceId,
      before: Object.fromEntries(changed.map((field) => [field, status[field]])),
      after: { name: parsed.data.name, ...Object.fromEntries(changed.map((field) => [field, parsed.data[field]])) },
      metadata: { boardId: status.boardId },
    });
    return done(id);
  });
}

export async function moveStatus(actor: Actor, id: string, direction: Direction): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "status");
    const { status, open } = await lockStatus(tx, id);
    if (!open) return archived;
    const ids = (await statusesOf(tx, status.boardId)).map((s) => s.id);
    const moved = reorder(ids, id, directionSchema.parse(direction));
    if (!moved) return done(id);

    for (const [position, statusId] of moved.next.entries()) {
      await tx.boardStatus.update({ where: { id: statusId }, data: { position } });
    }
    await recordAudit(tx, actor, {
      action: "status.updated",
      entityType: "status",
      entityId: id,
      workspaceId: status.workspaceId,
      before: { position: moved.from },
      after: { name: status.name, position: moved.to },
      metadata: { boardId: status.boardId },
    });
    return done(id);
  });
}

export async function deleteStatus(actor: Actor, id: string, replacementId?: string): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "status");
    const { status, open } = await lockStatus(tx, id);
    if (!open) return archived;
    if (await isLastOfMeaning(tx, status)) return { ok: false, code: "LAST_OF_MEANING" };

    const tickets = await tx.ticket.findMany({ where: { statusId: id }, select: { id: true } });
    const ticketIds = tickets.map((t) => t.id);
    if (ticketIds.length > 0) {
      const others = (await statusesOf(tx, status.boardId)).filter((s) => s.id !== id);
      if (!others.some((s) => s.id === replacementId)) return needsTarget;
      await tx.ticket.updateMany({ where: { statusId: id }, data: { statusId: replacementId } });
    }
    await tx.boardStatus.delete({ where: { id } });
    await recordAudit(tx, actor, {
      action: "status.deleted",
      entityType: "status",
      entityId: id,
      workspaceId: status.workspaceId,
      before: { name: status.name, meaning: status.meaning },
      metadata: { boardId: status.boardId, ...(ticketIds.length > 0 && { replacedBy: replacementId, ticketIds }) },
    });
    return done(id);
  });
}

/** What the settings screen shows. `inUse` counts deleted tickets too: they still point here. */
export async function getBoardSettings(actor: Actor, workspaceId: string, boardId: string) {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "board");
    const board = await tx.board.findUnique({
      where: { id: boardId, workspaceId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!board) throw missing("board", boardId);
    const count = { _count: { select: { tickets: true } } } as const;
    const groups = await tx.boardGroup.findMany({
      where: { boardId, deletedAt: null },
      orderBy: [...inOrder],
      include: count,
    });
    const statuses = await tx.boardStatus.findMany({ where: { boardId }, orderBy: [...inOrder], include: count });
    const columns = await liveColumns(tx, boardId);
    return {
      board,
      columns,
      groups: groups.map(({ id, name, color, _count }) => ({ id, name, color, inUse: _count.tickets })),
      statuses: statuses.map(({ id, name, color, meaning, _count }) => ({
        id,
        name,
        color,
        meaning,
        inUse: _count.tickets,
      })),
    };
  });
}
