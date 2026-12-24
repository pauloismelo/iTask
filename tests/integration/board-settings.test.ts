import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createBoard, deleteBoard } from "@/server/boards/service";
import {
  createGroup,
  createStatus,
  deleteGroup,
  deleteStatus,
  getBoardSettings,
  moveGroup,
  moveStatus,
  updateGroup,
  updateStatus,
} from "@/server/boards/settings";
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
const admin = actor("st-admin");
const user = actor("st-user");
const tech = actor("st-tech");

const rows = async (sql: string, ...values: unknown[]) => (await owner.query(sql, values)).rows;
const entries = (entityId: string) =>
  rows("SELECT * FROM audit_event WHERE entity_id = $1 ORDER BY occurred_at, id", entityId);

async function ok<T>(promise: Promise<{ ok: true; data: T } | { ok: false; code: string }>) {
  const result = await promise;
  if (!result.ok) throw new Error(result.code);
  return result.data;
}

/** A company with the User and the Technical, and one board. */
async function setUp(name: string) {
  const ws = id(name);
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [ws]);
  for (const person of [user, tech]) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, person.id]);
  }
  const boardId = (await ok(createBoard(admin, ws, { name: "Support", folderId: null }))).id;
  const settings = () => getBoardSettings(admin, ws, boardId);
  const { groups, statuses } = await settings();
  const status = (meaning: string) => statuses.find((s) => s.meaning === meaning)!.id;
  return { ws, boardId, settings, groupId: groups[0].id, status };
}

async function ticket(board: { ws: string; boardId: string }, groupId: string, statusId: string, parentId?: string) {
  const ticketId = randomUUID();
  await owner.query(
    `INSERT INTO ticket (id, workspace_id, board_id, group_id, status_id, requester_id, parent_id, title)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 't')`,
    [ticketId, board.ws, board.boardId, groupId, statusId, admin.id, parentId ?? null],
  );
  return ticketId;
}
const stored = async (ticketId: string) =>
  (await rows("SELECT group_id, status_id FROM ticket WHERE id = $1", ticketId))[0];

beforeAll(async () => {
  await owner.connect();
  for (const [person, role] of [
    [admin, "ADMIN"],
    [user, "USER"],
    [tech, "TECHNICAL"],
  ] as const) {
    await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $1 || '@example.com', $2::"Role")`, [
      person.id,
      role,
    ]);
  }
});
afterAll(() => owner.end());

describe("groups", () => {
  it("adds, renames, colors and orders them, recording each change", async () => {
    const board = await setUp("st-groups");
    const added = (await ok(createGroup(admin, board.boardId, { name: "  Urgent ", color: "red" }))).id;
    await ok(updateGroup(admin, added, { name: "Now", color: "amber" }));
    await ok(updateGroup(admin, added, { name: "Now", color: "amber" }));
    await ok(moveGroup(admin, added, "up"));

    expect((await board.settings()).groups.map((g) => [g.name, g.color])).toEqual([
      ["Now", "amber"],
      ["Group 1", "blue"],
    ]);
    expect(await entries(added)).toMatchObject([
      { action: "group.created", workspace_id: board.ws, after: { name: "Urgent", color: "red" } },
      { action: "group.updated", before: { name: "Urgent", color: "red" }, after: { name: "Now", color: "amber" } },
      { action: "group.updated", before: { position: 1 }, after: { position: 0 } },
    ]);
  });

  it("refuses an empty name or an unknown color", async () => {
    const board = await setUp("st-bad-group");
    for (const input of [
      { name: " ", color: "red" },
      { name: "x", color: "chartreuse" },
    ]) {
      expect(await createGroup(admin, board.boardId, input)).toEqual({ ok: false, code: "INVALID_INPUT" });
    }
  });

  it("never removes the last group", async () => {
    const board = await setUp("st-last-group");
    expect(await deleteGroup(admin, board.groupId)).toEqual({ ok: false, code: "LAST_GROUP" });
  });

  it("removes only one of two groups deleted at the same moment", async () => {
    const board = await setUp("st-race");
    const second = (await ok(createGroup(admin, board.boardId, { name: "Two", color: "red" }))).id;
    const results = await Promise.all([deleteGroup(admin, board.groupId), deleteGroup(admin, second)]);
    expect(results.map((r) => (r.ok ? "ok" : r.code)).sort()).toEqual(["LAST_GROUP", "ok"]);
  });

  it("moves the tickets, subitems included, before removing a group", async () => {
    const board = await setUp("st-move");
    const target = (await ok(createGroup(admin, board.boardId, { name: "Two", color: "red" }))).id;
    const parent = await ticket(board, board.groupId, board.status("NEW"));
    const sub = await ticket(board, board.groupId, board.status("NEW"), parent);

    expect(await deleteGroup(admin, board.groupId)).toEqual({ ok: false, code: "NEEDS_TARGET" });
    expect(await deleteGroup(admin, board.groupId, board.groupId)).toEqual({ ok: false, code: "NEEDS_TARGET" });
    await ok(deleteGroup(admin, board.groupId, target));

    expect((await board.settings()).groups.map((g) => g.id)).toEqual([target]);
    expect((await stored(parent)).group_id).toBe(target);
    expect((await stored(sub)).group_id).toBe(target);
    expect((await rows("SELECT deleted_at FROM board_group WHERE id = $1", board.groupId))[0].deleted_at).toBeTruthy();
    expect((await entries(board.groupId)).at(-1)).toMatchObject({
      action: "group.deleted",
      before: { name: "Group 1" },
      metadata: { movedTo: target, ticketIds: [parent] },
    });
  });
});

describe("statuses", () => {
  it("adds, edits and orders them", async () => {
    const board = await setUp("st-statuses");
    const input = { name: "Triage", color: "purple", meaning: "NEW" };
    const added = (await ok(createStatus(admin, board.boardId, input))).id;
    await ok(updateStatus(admin, added, { ...input, name: "Sorting" }));
    for (let i = 0; i < 5; i++) await ok(moveStatus(admin, added, "up"));

    const { statuses } = await board.settings();
    expect(statuses[0]).toMatchObject({ name: "Sorting", meaning: "NEW", color: "purple", inUse: 0 });
    expect((await entries(added)).map((e) => e.action)).toEqual([
      "status.created",
      "status.updated",
      ...Array(5).fill("status.updated"),
    ]);
  });

  it("keeps at least one status of every meaning", async () => {
    const board = await setUp("st-meaning");
    const only = board.status("RESOLVED");
    expect(await deleteStatus(admin, only)).toEqual({ ok: false, code: "LAST_OF_MEANING" });
    expect(await updateStatus(admin, only, { name: "Done", color: "green", meaning: "CLOSED" })).toEqual({
      ok: false,
      code: "LAST_OF_MEANING",
    });

    await ok(createStatus(admin, board.boardId, { name: "Fixed", color: "green", meaning: "RESOLVED" }));
    await ok(deleteStatus(admin, only));
    expect((await board.settings()).statuses.map((s) => s.name)).not.toContain("Resolved");
  });

  it("removes a status in use only by choosing another for its tickets", async () => {
    const board = await setUp("st-replace");
    const extra = (await ok(createStatus(admin, board.boardId, { name: "Triage", color: "red", meaning: "NEW" }))).id;
    const held = await ticket(board, board.groupId, extra);
    const other = await setUp("st-replace-other");

    expect((await board.settings()).statuses.find((s) => s.id === extra)?.inUse).toBe(1);
    for (const target of [undefined, extra, other.status("NEW")]) {
      expect(await deleteStatus(admin, extra, target)).toEqual({ ok: false, code: "NEEDS_TARGET" });
    }
    await ok(deleteStatus(admin, extra, board.status("NEW")));

    expect((await stored(held)).status_id).toBe(board.status("NEW"));
    expect((await entries(extra)).at(-1)).toMatchObject({
      action: "status.deleted",
      before: { name: "Triage", meaning: "NEW" },
      metadata: { replacedBy: board.status("NEW"), ticketIds: [held] },
    });
  });
});

describe("guards", () => {
  it("changes nothing when the audit entry fails", async () => {
    const board = await setUp("st-rollback");
    const group = (await ok(createGroup(admin, board.boardId, { name: "Two", color: "red" }))).id;
    const held = await ticket(board, group, board.status("NEW"));
    const spare = (await ok(createStatus(admin, board.boardId, { name: "Spare", color: "red", meaning: "NEW" }))).id;
    const before = await board.settings();
    audit.fails = true;
    for (const attempt of [
      () => createGroup(admin, board.boardId, { name: "x", color: "red" }),
      () => updateGroup(admin, group, { name: "x", color: "red" }),
      () => deleteGroup(admin, group, board.groupId),
      () => createStatus(admin, board.boardId, { name: "x", color: "red", meaning: "NEW" }),
      () => moveStatus(admin, board.status("NEW"), "down"),
      () => moveGroup(admin, group, "up"),
      () => updateStatus(admin, spare, { name: "x", color: "red", meaning: "NEW" }),
      () => deleteStatus(admin, spare),
    ]) {
      await expect(attempt()).rejects.toThrow("audit is down");
    }
    audit.fails = false;
    expect(await board.settings()).toEqual(before);
    expect((await stored(held)).group_id).toBe(group);
  });

  it("changes nothing in an archived company, which stays readable", async () => {
    const board = await setUp("st-archived");
    await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [board.ws]);
    const archived = { ok: false, code: "ARCHIVED" };
    expect(await createGroup(admin, board.boardId, { name: "x", color: "red" })).toEqual(archived);
    expect(await updateStatus(admin, board.status("NEW"), { name: "x", color: "red", meaning: "NEW" })).toEqual(
      archived,
    );
    expect((await board.settings()).groups).toHaveLength(1);
  });

  it.each([
    ["User", user],
    ["Technical", tech],
  ])("refuses a %s on everything and records it", async (label, person) => {
    const board = await setUp(`st-guard-${label}`);
    const attempts = [
      () => getBoardSettings(person, board.ws, board.boardId),
      () => createGroup(person, board.boardId, { name: "x", color: "red" }),
      () => updateGroup(person, board.groupId, { name: "x", color: "red" }),
      () => moveGroup(person, board.groupId, "up"),
      () => deleteGroup(person, board.groupId),
      () => createStatus(person, board.boardId, { name: "x", color: "red", meaning: "NEW" }),
      () => updateStatus(person, board.status("NEW"), { name: "x", color: "red", meaning: "NEW" }),
      () => moveStatus(person, board.status("NEW"), "up"),
      () => deleteStatus(person, board.status("NEW")),
    ];
    const count = async () =>
      (await rows("SELECT count(*)::int AS n FROM audit_event WHERE actor_id = $1", person.id))[0].n;
    const before = await count();
    for (const attempt of attempts) await expect(attempt()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await count()) - before).toBe(attempts.length);
  });

  it("treats a deleted board, or one of another company, as not found", async () => {
    const board = await setUp("st-gone");
    const other = await setUp("st-gone-other");
    await expect(getBoardSettings(admin, other.ws, board.boardId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await ok(deleteBoard(admin, board.boardId));
    await expect(board.settings()).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(createGroup(admin, board.boardId, { name: "x", color: "red" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
