// No "server-only" here: tests import this module.
import { z } from "zod";
import { COLUMN_TYPES } from "@/lib/column";
import type { AuditAction } from "../audit-actions";
import { type Actor, recordAudit, type Tx, withActor } from "../db";
import { assertAdmin } from "../permissions";
import { archived, type Direction, directionSchema, inOrder, lockBoard, missing, reorder } from "./shared";

export type ColumnFailure = "INVALID_INPUT" | "ARCHIVED";
type Result = { ok: true; data: { id: string } } | { ok: false; code: ColumnFailure };

const name = z.string().trim().min(1).max(60);
const newColumn = z.object({ name, type: z.enum(COLUMN_TYPES) });
const rename = z.object({ name });

const invalid = { ok: false, code: "INVALID_INPUT" } as const;
const done = (id: string) => ({ ok: true, data: { id } }) as const;

export const liveColumns = (tx: Tx, boardId: string) =>
  tx.boardColumn.findMany({
    where: { boardId, deletedAt: null },
    orderBy: [...inOrder],
    select: { id: true, name: true, type: true },
  });

type Column = { id: string; boardId: string; workspaceId: string; name: string };

/** A change to an existing column by an Administrator, in turn with the company's other changes. */
async function onColumn(actor: Actor, id: string, change: (tx: Tx, column: Column) => Promise<Result>) {
  return withActor(actor, async (tx): Promise<Result> => {
    await assertAdmin(tx, actor, "column");
    const found = await tx.boardColumn.findUnique({ where: { id }, select: { boardId: true } });
    if (!found) throw missing("column", id);
    const { open } = await lockBoard(tx, found.boardId);
    const column = await tx.boardColumn.findUnique({ where: { id, deletedAt: null } });
    if (!column) throw missing("column", id);
    return open ? change(tx, column) : archived;
  });
}

function record(tx: Tx, actor: Actor, column: Column, action: AuditAction, before?: object, after?: object) {
  return recordAudit(tx, actor, {
    action,
    entityType: "column",
    entityId: column.id,
    workspaceId: column.workspaceId,
    before,
    after,
    metadata: { boardId: column.boardId },
  });
}

export async function createColumn(actor: Actor, boardId: string, input: unknown): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "column");
    const parsed = newColumn.safeParse(input);
    if (!parsed.success) return invalid;
    const { board, open } = await lockBoard(tx, boardId);
    if (!open) return archived;

    const { _max } = await tx.boardColumn.aggregate({ where: { boardId }, _max: { position: true } });
    const column = await tx.boardColumn.create({
      data: { ...parsed.data, boardId, workspaceId: board.workspaceId, position: (_max.position ?? -1) + 1 },
    });
    await record(tx, actor, column, "column.created", undefined, parsed.data);
    return done(column.id);
  });
}

export async function updateColumn(actor: Actor, id: string, input: unknown): Promise<Result> {
  return onColumn(actor, id, async (tx, column) => {
    const parsed = rename.safeParse(input);
    if (!parsed.success) return invalid;
    if (parsed.data.name === column.name) return done(id);

    await tx.boardColumn.update({ where: { id }, data: parsed.data });
    await record(tx, actor, column, "column.updated", { name: column.name }, parsed.data);
    return done(id);
  });
}

export async function moveColumn(actor: Actor, id: string, direction: Direction): Promise<Result> {
  return onColumn(actor, id, async (tx, column) => {
    const ids = (await liveColumns(tx, column.boardId)).map((c) => c.id);
    const moved = reorder(ids, id, directionSchema.parse(direction));
    if (!moved) return done(id);

    for (const [position, columnId] of moved.next.entries()) {
      await tx.boardColumn.update({ where: { id: columnId }, data: { position } });
    }
    const after = { name: column.name, position: moved.to };
    await record(tx, actor, column, "column.updated", { position: moved.from }, after);
    return done(id);
  });
}

/** Hidden, never erased: its values stay. */
export async function deleteColumn(actor: Actor, id: string): Promise<Result> {
  return onColumn(actor, id, async (tx, column) => {
    await tx.boardColumn.update({ where: { id }, data: { deletedAt: new Date() } });
    await record(tx, actor, column, "column.deleted", { name: column.name });
    return done(id);
  });
}
