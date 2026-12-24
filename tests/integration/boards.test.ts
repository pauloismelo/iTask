import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createBoard,
  createFolder,
  deleteBoard,
  deleteFolder,
  listBoards,
  moveBoard,
  moveFolder,
  renameFolder,
  updateBoard,
} from "@/server/boards/service";
import type { Actor } from "@/server/db";

const audit = vi.hoisted(() => ({ fails: false }));
vi.mock("@/server/db", async (importOriginal) => {
  const db = await importOriginal<typeof import("@/server/db")>();
  return {
    ...db,
    recordAudit: (...args: Parameters<typeof db.recordAudit>) => {
      if (audit.fails) throw new Error("audit is down");
      return db.recordAudit(...args);
    },
  };
});

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const id = (name: string) => `${name}-${run}`;
const actor = (name: string): Actor => ({ id: id(name), meta: { ip: "203.0.113.7" } });
const admin = actor("bs-admin");
const user = actor("bs-user");
const tech = actor("bs-tech");
const outsider = actor("bs-outsider");

const rows = async (sql: string, ...values: unknown[]) => (await owner.query(sql, values)).rows;
const board = async (boardId: string) => (await rows("SELECT * FROM board WHERE id = $1", boardId))[0];
const folder = async (folderId: string) => (await rows("SELECT * FROM folder WHERE id = $1", folderId))[0];
const entries = (entityId: string) =>
  rows("SELECT * FROM audit_event WHERE entity_id = $1 ORDER BY occurred_at, id", entityId);

/** A company of its own, with the User and the Technical in it. */
async function company(name: string) {
  const ws = id(name);
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [ws]);
  for (const person of [user, tech]) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, person.id]);
  }
  return ws;
}

async function ok<T>(promise: Promise<{ ok: true; data: T } | { ok: false; code: string }>) {
  const result = await promise;
  if (!result.ok) throw new Error(result.code);
  return result.data;
}
const newBoard = async (ws: string, name: string, folderId: string | null = null) =>
  (await ok(createBoard(admin, ws, { name, folderId }))).id;
const newFolder = async (ws: string, name: string) => (await ok(createFolder(admin, ws, { name }))).id;
const names = async (who: Actor, ws: string) => (await listBoards(who, ws)).boards.map((b) => b.name);

beforeAll(async () => {
  await owner.connect();
  for (const [person, role] of [
    [admin, "ADMIN"],
    [user, "USER"],
    [tech, "TECHNICAL"],
    [outsider, "TECHNICAL"],
  ] as const) {
    await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $1 || '@example.com', $2::"Role")`, [
      person.id,
      role,
    ]);
  }
});
afterAll(() => owner.end());

describe("creating a board", () => {
  it("has one group, the five statuses and no columns, and is recorded once", async () => {
    const ws = await company("bs-new");
    const boardId = await newBoard(ws, "  Support  ");

    expect(await board(boardId)).toMatchObject({ name: "Support", workspace_id: ws, folder_id: null });
    expect(await rows("SELECT name FROM board_group WHERE board_id = $1", boardId)).toEqual([{ name: "Group 1" }]);
    expect(
      await rows("SELECT name, meaning::text FROM board_status WHERE board_id = $1 ORDER BY position", boardId),
    ).toEqual([
      { name: "New", meaning: "NEW" },
      { name: "In Progress", meaning: "IN_PROGRESS" },
      { name: "Waiting on User", meaning: "WAITING" },
      { name: "Resolved", meaning: "RESOLVED" },
      { name: "Closed", meaning: "CLOSED" },
    ]);
    expect(await rows("SELECT 1 FROM board_column WHERE board_id = $1", boardId)).toEqual([]);
    expect(await entries(boardId)).toMatchObject([
      { action: "board.created", actor_id: admin.id, workspace_id: ws, after: { name: "Support", folderId: null } },
    ]);
  });

  it("refuses an empty or long name", async () => {
    const ws = await company("bs-names");
    for (const name of ["   ", "x".repeat(101)]) {
      expect(await createBoard(admin, ws, { name, folderId: null })).toEqual({ ok: false, code: "INVALID_NAME" });
    }
  });

  it("keeps one board when the same name is created twice at the same moment", async () => {
    const ws = await company("bs-twice");
    const results = await Promise.all(
      ["Support", "support"].map((name) => createBoard(admin, ws, { name, folderId: null })),
    );
    expect(results.map((r) => (r.ok ? "ok" : r.code)).sort()).toEqual(["NAME_TAKEN", "ok"]);
  });

  it("refuses a folder of another company", async () => {
    const [ws, other] = [await company("bs-here"), await company("bs-there")];
    const folderId = await newFolder(other, "Elsewhere");
    expect(await createBoard(admin, ws, { name: "Support", folderId })).toEqual({ ok: false, code: "INVALID_FOLDER" });
  });

  it("creates nothing when the audit entry fails", async () => {
    const ws = await company("bs-rollback");
    audit.fails = true;
    await expect(createBoard(admin, ws, { name: "Support", folderId: null })).rejects.toThrow("audit is down");
    audit.fails = false;
    expect(await rows("SELECT 1 FROM board WHERE workspace_id = $1", ws)).toEqual([]);
    expect(await rows("SELECT 1 FROM board_status WHERE workspace_id = $1", ws)).toEqual([]);
  });
});

describe("changing boards and folders", () => {
  it("renames and moves a board, recording only what changed", async () => {
    const ws = await company("bs-edit");
    const folderId = await newFolder(ws, "Help desk");
    const boardId = await newBoard(ws, "Support");

    await ok(updateBoard(admin, boardId, { name: "Tickets", folderId }));
    await ok(updateBoard(admin, boardId, { name: "Tickets", folderId }));

    expect(await board(boardId)).toMatchObject({ name: "Tickets", folder_id: folderId });
    expect((await entries(boardId)).slice(1)).toMatchObject([
      {
        action: "board.updated",
        before: { name: "Support", folderId: null },
        after: { name: "Tickets", folderId },
      },
    ]);
  });

  it("orders boards inside their folder", async () => {
    const ws = await company("bs-order");
    const [first, , third] = [await newBoard(ws, "A"), await newBoard(ws, "B"), await newBoard(ws, "C")];

    await ok(moveBoard(admin, third, "up"));
    expect(await names(admin, ws)).toEqual(["A", "C", "B"]);
    await ok(moveBoard(admin, first, "up"));
    expect(await names(admin, ws)).toEqual(["A", "C", "B"]);
    await ok(moveBoard(admin, first, "down"));
    expect(await names(admin, ws)).toEqual(["C", "A", "B"]);

    expect((await entries(third)).map((e) => e.action)).toEqual(["board.created", "board.updated"]);
  });

  it("renames and orders folders", async () => {
    const ws = await company("bs-folders");
    const one = await newFolder(ws, "One");
    const two = await newFolder(ws, "Two");

    await ok(renameFolder(admin, one, { name: "First" }));
    await ok(moveFolder(admin, two, "up"));

    expect((await listBoards(admin, ws)).folders.map((f) => f.name)).toEqual(["Two", "First"]);
    expect((await entries(one)).map((e) => e.action)).toEqual(["folder.created", "folder.updated"]);
  });

  it("keeps the boards of a deleted folder, outside any folder", async () => {
    const ws = await company("bs-unfile");
    const folderId = await newFolder(ws, "Help desk");
    await newBoard(ws, "Loose");
    const inside = await newBoard(ws, "Inside", folderId);

    await ok(deleteFolder(admin, folderId));

    expect(await folder(folderId)).toBeUndefined();
    expect(await board(inside)).toMatchObject({ folder_id: null, deleted_at: null });
    expect(await names(admin, ws)).toEqual(["Loose", "Inside"]);
    expect((await entries(folderId)).at(-1)).toMatchObject({
      action: "folder.deleted",
      before: { name: "Help desk", boardIds: [inside] },
    });
  });

  it("hides a deleted board, keeping its data, and frees its name", async () => {
    const ws = await company("bs-delete");
    const boardId = await newBoard(ws, "Support");

    await ok(deleteBoard(admin, boardId));

    expect(await board(boardId)).toMatchObject({ deleted_at: expect.any(Date) });
    expect(await names(admin, ws)).toEqual([]);
    expect(await names(user, ws)).toEqual([]);
    expect((await entries(boardId)).at(-1)).toMatchObject({ action: "board.deleted", before: { name: "Support" } });
    await expect(deleteBoard(admin, boardId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await newBoard(ws, "Support");
  });

  it("changes nothing when the audit entry fails", async () => {
    const ws = await company("bs-stuck");
    const folderId = await newFolder(ws, "Folder");
    const boardId = await newBoard(ws, "Support", folderId);
    const nextBoard = await newBoard(ws, "Next", folderId);
    const nextFolder = await newFolder(ws, "Another");
    audit.fails = true;
    for (const attempt of [
      () => createFolder(admin, ws, { name: "New" }),
      () => moveFolder(admin, nextFolder, "up"),
      () => moveBoard(admin, nextBoard, "up"),
      () => updateBoard(admin, boardId, { name: "Other", folderId: null }),
      () => deleteBoard(admin, boardId),
      () => renameFolder(admin, folderId, { name: "Other" }),
      () => deleteFolder(admin, folderId),
    ]) {
      await expect(attempt()).rejects.toThrow("audit is down");
    }
    audit.fails = false;
    expect(await board(boardId)).toMatchObject({ name: "Support", folder_id: folderId, deleted_at: null });
    expect(await folder(folderId)).toMatchObject({ name: "Folder", position: 0 });
    expect(await folder(nextFolder)).toMatchObject({ position: 1 });
    expect(await board(nextBoard)).toMatchObject({ position: 1 });
    expect((await listBoards(admin, ws)).folders).toHaveLength(2);
  });

  it("changes nothing in an archived company", async () => {
    const ws = await company("bs-archived");
    const folderId = await newFolder(ws, "Folder");
    const boardId = await newBoard(ws, "Support");
    await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [ws]);
    const archived = { ok: false, code: "ARCHIVED" };

    expect(await createFolder(admin, ws, { name: "New" })).toEqual(archived);
    expect(await createBoard(admin, ws, { name: "New", folderId: null })).toEqual(archived);
    expect(await updateBoard(admin, boardId, { name: "New", folderId: null })).toEqual(archived);
    expect(await deleteBoard(admin, boardId)).toEqual(archived);
    expect(await deleteFolder(admin, folderId)).toEqual(archived);
    expect(await names(admin, ws)).toEqual(["Support"]);
  });
});

describe("who may do what", () => {
  it.each([
    ["User", user],
    ["Technical", tech],
  ])("refuses a %s on every change and records it", async (label, person) => {
    const ws = await company(`bs-guard-${label}`);
    const folderId = await newFolder(ws, "Folder");
    const boardId = await newBoard(ws, "Support");
    const attempts = [
      () => createFolder(person, ws, { name: "x" }),
      () => renameFolder(person, folderId, { name: "x" }),
      () => moveFolder(person, folderId, "up"),
      () => deleteFolder(person, folderId),
      () => createBoard(person, ws, { name: "x", folderId: null }),
      () => updateBoard(person, boardId, { name: "x", folderId: null }),
      () => moveBoard(person, boardId, "up"),
      () => deleteBoard(person, boardId),
    ];
    const before = await rows("SELECT count(*)::int AS n FROM audit_event WHERE actor_id = $1", person.id);

    for (const attempt of attempts) await expect(attempt()).rejects.toMatchObject({ code: "FORBIDDEN" });

    const after = await rows("SELECT count(*)::int AS n FROM audit_event WHERE actor_id = $1", person.id);
    expect(after[0].n - before[0].n).toBe(attempts.length);
    expect(await names(person, ws)).toEqual(["Support"]);
  });

  it("shows members the folders and boards, and others nothing", async () => {
    const ws = await company("bs-visible");
    await newBoard(ws, "Support", await newFolder(ws, "Help desk"));

    expect(await listBoards(user, ws)).toMatchObject({
      folders: [{ name: "Help desk" }],
      boards: [{ name: "Support" }],
    });
    expect(await listBoards(outsider, ws)).toEqual({ folders: [], boards: [] });
  });

  it("records an unknown board or folder as not found", async () => {
    await expect(deleteBoard(admin, id("missing"))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteFolder(admin, id("missing"))).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await entries(id("missing"))).map((e) => e.action)).toEqual(["access.denied", "access.denied"]);
  });
});
