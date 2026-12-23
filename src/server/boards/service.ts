// No "server-only" here: tests import this module.
import { z } from "zod";
import messages from "../../../messages/en.json";
import { type Actor, recordAudit, type Tx, withActor } from "../db";
import { AccessDeniedError } from "../errors";
import { assertAdmin } from "../permissions";

export type BoardFailure = "INVALID_NAME" | "INVALID_FOLDER" | "NAME_TAKEN" | "ARCHIVED";
type Result = { ok: true; data: { id: string } } | { ok: false; code: BoardFailure };
export type Direction = "up" | "down";

const name = z.string().trim().min(1).max(100);
const folderSchema = z.object({ name });
const boardSchema = z.object({ name, folderId: z.string().max(100).nullable() });
const directionSchema = z.enum(["up", "down"]);

const invalid = { ok: false, code: "INVALID_NAME" } as const;
const archived = { ok: false, code: "ARCHIVED" } as const;
const inOrder = [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }] as const;

const missing = (entityType: "workspace" | "folder" | "board", entityId: string) =>
  new AccessDeniedError({ code: "NOT_FOUND", entityType, entityId: entityId.slice(0, 100) });

// Every change in a company waits its turn on the company's row, so positions cannot collide.
async function lockCompany(tx: Tx, id: string) {
  await tx.$executeRaw`SELECT 1 FROM workspace WHERE id = ${id} FOR UPDATE`;
  const company = await tx.workspace.findUnique({ where: { id }, select: { archivedAt: true } });
  if (!company) throw missing("workspace", id);
  return company.archivedAt === null;
}

// Looked up again after the lock: someone may have changed it while we waited.
async function lockFolder(tx: Tx, id: string) {
  const found = await tx.folder.findUnique({ where: { id }, select: { workspaceId: true } });
  if (!found) throw missing("folder", id);
  const open = await lockCompany(tx, found.workspaceId);
  const folder = await tx.folder.findUnique({ where: { id } });
  if (!folder) throw missing("folder", id);
  return { folder, open };
}

async function lockBoard(tx: Tx, id: string) {
  const found = await tx.board.findUnique({ where: { id }, select: { workspaceId: true } });
  if (!found) throw missing("board", id);
  const open = await lockCompany(tx, found.workspaceId);
  const board = await tx.board.findUnique({ where: { id, deletedAt: null } });
  if (!board) throw missing("board", id);
  return { board, open };
}

// The unique index decides, so two requests at the same moment cannot both win.
async function reportingTakenName(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002") return { ok: false, code: "NAME_TAKEN" };
    throw error;
  }
}

async function nextBoardPosition(tx: Tx, workspaceId: string, folderId: string | null) {
  const { _max } = await tx.board.aggregate({ where: { workspaceId, folderId }, _max: { position: true } });
  return (_max.position ?? -1) + 1;
}

const folderExists = (tx: Tx, id: string, workspaceId: string) => tx.folder.count({ where: { id, workspaceId } });

/** Returns the new order when the item moved, or nothing at either end. */
function reorder(ids: string[], id: string, direction: Direction) {
  const from = ids.indexOf(id);
  const to = from + (direction === "up" ? -1 : 1);
  if (to < 0 || to >= ids.length) return;
  const next = [...ids];
  [next[from], next[to]] = [next[to], next[from]];
  return { next, from, to };
}

export async function createFolder(actor: Actor, workspaceId: string, input: unknown): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "folder");
    const parsed = folderSchema.safeParse(input);
    if (!parsed.success) return invalid;
    if (!(await lockCompany(tx, workspaceId))) return archived;

    const { _max } = await tx.folder.aggregate({ where: { workspaceId }, _max: { position: true } });
    const { id } = await tx.folder.create({
      data: { workspaceId, name: parsed.data.name, position: (_max.position ?? -1) + 1 },
    });
    await recordAudit(tx, actor, {
      action: "folder.created",
      entityType: "folder",
      entityId: id,
      workspaceId,
      after: { name: parsed.data.name },
    });
    return { ok: true, data: { id } };
  });
}

export async function renameFolder(actor: Actor, id: string, input: unknown): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "folder");
    const parsed = folderSchema.safeParse(input);
    if (!parsed.success) return invalid;
    const { folder, open } = await lockFolder(tx, id);
    if (!open) return archived;
    if (folder.name === parsed.data.name) return { ok: true, data: { id } };

    await tx.folder.update({ where: { id }, data: { name: parsed.data.name } });
    await recordAudit(tx, actor, {
      action: "folder.updated",
      entityType: "folder",
      entityId: id,
      workspaceId: folder.workspaceId,
      before: { name: folder.name },
      after: { name: parsed.data.name },
    });
    return { ok: true, data: { id } };
  });
}

export async function moveFolder(actor: Actor, id: string, direction: Direction): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "folder");
    const { folder, open } = await lockFolder(tx, id);
    if (!open) return archived;
    const siblings = await tx.folder.findMany({
      where: { workspaceId: folder.workspaceId },
      orderBy: [...inOrder],
      select: { id: true },
    });
    const moved = reorder(
      siblings.map((f) => f.id),
      id,
      directionSchema.parse(direction),
    );
    if (!moved) return { ok: true, data: { id } };

    for (const [position, folderId] of moved.next.entries()) {
      await tx.folder.update({ where: { id: folderId }, data: { position } });
    }
    await recordAudit(tx, actor, {
      action: "folder.updated",
      entityType: "folder",
      entityId: id,
      workspaceId: folder.workspaceId,
      before: { position: moved.from },
      after: { name: folder.name, position: moved.to },
    });
    return { ok: true, data: { id } };
  });
}

/** The folder goes; its boards stay, outside any folder. */
export async function deleteFolder(actor: Actor, id: string): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "folder");
    const { folder, open } = await lockFolder(tx, id);
    if (!open) return archived;

    // Deleted boards too, or the folder could not be removed.
    const boards = await tx.board.findMany({ where: { folderId: id }, orderBy: [...inOrder] });
    let position = await nextBoardPosition(tx, folder.workspaceId, null);
    for (const board of boards) {
      await tx.board.update({ where: { id: board.id }, data: { folderId: null, position: position++ } });
    }
    await tx.folder.delete({ where: { id } });
    await recordAudit(tx, actor, {
      action: "folder.deleted",
      entityType: "folder",
      entityId: id,
      workspaceId: folder.workspaceId,
      before: { name: folder.name, boardIds: boards.filter((b) => !b.deletedAt).map((b) => b.id) },
    });
    return { ok: true, data: { id } };
  });
}

/** A new board comes with one group and the five default statuses. */
export async function createBoard(actor: Actor, workspaceId: string, input: unknown): Promise<Result> {
  return reportingTakenName(() =>
    withActor(actor, async (tx) => {
      await assertAdmin(tx, actor, "board");
      const parsed = boardSchema.safeParse(input);
      if (!parsed.success) return invalid;
      if (!(await lockCompany(tx, workspaceId))) return archived;
      const { name, folderId } = parsed.data;
      if (folderId && !(await folderExists(tx, folderId, workspaceId))) return { ok: false, code: "INVALID_FOLDER" };

      const position = await nextBoardPosition(tx, workspaceId, folderId);
      const { id } = await tx.board.create({ data: { workspaceId, folderId, name, position } });
      const of = { workspaceId, boardId: id };
      const group = { name: messages.Defaults.group, color: "blue" };
      await tx.boardGroup.create({ data: { ...of, ...group, position: 0 } });
      const names = messages.Defaults.statuses;
      const statuses = (
        [
          ["NEW", "slate"],
          ["IN_PROGRESS", "blue"],
          ["WAITING", "amber"],
          ["RESOLVED", "green"],
          ["CLOSED", "gray"],
        ] as const
      ).map(([meaning, color], position) => ({ ...of, name: names[meaning], meaning, color, position }));
      await tx.boardStatus.createMany({ data: statuses });

      await recordAudit(tx, actor, {
        action: "board.created",
        entityType: "board",
        entityId: id,
        workspaceId,
        after: { name, folderId, group: group.name, statuses: statuses.map((s) => s.name) },
      });
      return { ok: true, data: { id } };
    }),
  );
}

/** Renames the board, or moves it to another folder. */
export async function updateBoard(actor: Actor, id: string, input: unknown): Promise<Result> {
  return reportingTakenName(() =>
    withActor(actor, async (tx) => {
      await assertAdmin(tx, actor, "board");
      const parsed = boardSchema.safeParse(input);
      if (!parsed.success) return invalid;
      const { board, open } = await lockBoard(tx, id);
      if (!open) return archived;
      const { name, folderId } = parsed.data;
      if (folderId && !(await folderExists(tx, folderId, board.workspaceId))) {
        return { ok: false, code: "INVALID_FOLDER" };
      }

      const changed = (["name", "folderId"] as const).filter((field) => board[field] !== parsed.data[field]);
      if (changed.length === 0) return { ok: true, data: { id } };

      const position =
        board.folderId === folderId ? board.position : await nextBoardPosition(tx, board.workspaceId, folderId);
      await tx.board.update({ where: { id }, data: { name, folderId, position } });
      await recordAudit(tx, actor, {
        action: "board.updated",
        entityType: "board",
        entityId: id,
        workspaceId: board.workspaceId,
        before: Object.fromEntries(changed.map((field) => [field, board[field]])),
        after: { name, ...Object.fromEntries(changed.map((field) => [field, parsed.data[field]])) },
      });
      return { ok: true, data: { id } };
    }),
  );
}

export async function moveBoard(actor: Actor, id: string, direction: Direction): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "board");
    const { board, open } = await lockBoard(tx, id);
    if (!open) return archived;
    const siblings = await tx.board.findMany({
      where: { workspaceId: board.workspaceId, folderId: board.folderId, deletedAt: null },
      orderBy: [...inOrder],
      select: { id: true },
    });
    const moved = reorder(
      siblings.map((b) => b.id),
      id,
      directionSchema.parse(direction),
    );
    if (!moved) return { ok: true, data: { id } };

    for (const [position, boardId] of moved.next.entries()) {
      await tx.board.update({ where: { id: boardId }, data: { position } });
    }
    await recordAudit(tx, actor, {
      action: "board.updated",
      entityType: "board",
      entityId: id,
      workspaceId: board.workspaceId,
      before: { position: moved.from },
      after: { name: board.name, position: moved.to },
    });
    return { ok: true, data: { id } };
  });
}

/** Hidden, never erased. */
export async function deleteBoard(actor: Actor, id: string): Promise<Result> {
  return withActor(actor, async (tx) => {
    await assertAdmin(tx, actor, "board");
    const { board, open } = await lockBoard(tx, id);
    if (!open) return archived;

    await tx.board.update({ where: { id }, data: { deletedAt: new Date() } });
    await recordAudit(tx, actor, {
      action: "board.deleted",
      entityType: "board",
      entityId: id,
      workspaceId: board.workspaceId,
      before: { name: board.name },
    });
    return { ok: true, data: { id } };
  });
}

/** The folders and boards of a company. Row-level security decides who sees them. */
export async function listBoards(actor: Actor, workspaceId: string) {
  return withActor(actor, async (tx) => ({
    folders: await tx.folder.findMany({
      where: { workspaceId },
      orderBy: [...inOrder],
      select: { id: true, name: true },
    }),
    boards: await tx.board.findMany({
      where: { workspaceId, deletedAt: null },
      orderBy: [...inOrder],
      select: { id: true, name: true, folderId: true },
    }),
  }));
}
