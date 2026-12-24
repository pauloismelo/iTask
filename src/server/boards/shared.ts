// No "server-only" here: tests import the services that use this.
import { z } from "zod";
import type { Tx } from "../db";
import { AccessDeniedError } from "../errors";

export type Direction = "up" | "down";
export const directionSchema = z.enum(["up", "down"]);
export const archived = { ok: false, code: "ARCHIVED" } as const;
export const inOrder = [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }] as const;

export type BoardEntity = "workspace" | "folder" | "board" | "group" | "status" | "column" | "ticket" | "comment" | "file";

export const missing = (entityType: BoardEntity, entityId: string) =>
  new AccessDeniedError({ code: "NOT_FOUND", entityType, entityId: entityId.slice(0, 100) });

/**
 * Every change in a company waits its turn on the company's row, so positions cannot collide and
 * "the last one" rules hold. Returns false when the company is archived.
 */
export async function lockCompany(tx: Tx, id: string) {
  await tx.$executeRaw`SELECT 1 FROM workspace WHERE id = ${id} FOR UPDATE`;
  const company = await tx.workspace.findUnique({ where: { id }, select: { archivedAt: true } });
  if (!company) throw missing("workspace", id);
  return company.archivedAt === null;
}

// Looked up again after the lock: someone may have changed it while we waited.
export async function lockBoard(tx: Tx, id: string) {
  const found = await tx.board.findUnique({ where: { id }, select: { workspaceId: true } });
  if (!found) throw missing("board", id);
  const open = await lockCompany(tx, found.workspaceId);
  const board = await tx.board.findUnique({ where: { id, deletedAt: null } });
  if (!board) throw missing("board", id);
  return { board, open };
}

/** Returns the new order when the item moved, or nothing at either end. */
export function reorder(ids: string[], id: string, direction: Direction) {
  const from = ids.indexOf(id);
  const to = from + (direction === "up" ? -1 : 1);
  if (to < 0 || to >= ids.length) return;
  const next = [...ids];
  [next[from], next[to]] = [next[to], next[from]];
  return { next, from, to };
}
