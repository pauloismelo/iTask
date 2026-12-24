import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createColumn, deleteColumn, moveColumn, updateColumn } from "@/server/boards/columns";
import { createBoard } from "@/server/boards/service";
import { getBoardSettings } from "@/server/boards/settings";
import { type Actor, withActor } from "@/server/db";
import { createTicket, getTicket, listTickets } from "@/server/tickets/service";
import { setValue } from "@/server/tickets/values";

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
const admin = actor("co-admin");
const boss = actor("co-boss"); // another Administrator, on no ticket
const ana = actor("co-ana");
const bia = actor("co-bia");
const tina = actor("co-tina");
const outsider = actor("co-outsider");

const rows = async (sql: string, ...values: unknown[]) => (await owner.query(sql, values)).rows;
const entries = (entityId: string) =>
  rows("SELECT * FROM audit_event WHERE entity_id = $1 ORDER BY occurred_at, id", entityId);

async function ok<T>(promise: Promise<{ ok: true; data: T } | { ok: false; code: string }>) {
  const result = await promise;
  if (!result.ok) throw new Error(result.code);
  return result.data;
}

/** A company with two Users and a Technical, a board, and a ticket of Ana's. */
async function setUp(name: string) {
  const ws = id(name);
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [ws]);
  for (const person of [ana, bia, tina]) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, person.id]);
  }
  const boardId = (await ok(createBoard(admin, ws, { name: "Support", folderId: null }))).id;
  const ticket = (await ok(createTicket(ana, boardId, { title: "Printer" }))).id;
  const column = async (type: string, title = type) =>
    (await ok(createColumn(admin, boardId, { name: title, type }))).id;
  const list = (who: Actor) => listTickets(who, ws, boardId);
  const columns = async () => (await getBoardSettings(admin, ws, boardId)).columns;
  return { ws, boardId, ticket, column, list, columns };
}

beforeAll(async () => {
  await owner.connect();
  for (const [person, role] of [
    [admin, "ADMIN"],
    [boss, "ADMIN"],
    [ana, "USER"],
    [bia, "USER"],
    [tina, "TECHNICAL"],
    [outsider, "TECHNICAL"],
  ] as const) {
    await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $1 || '@example.com', $2::"Role")`, [
      person.id,
      role,
    ]);
  }
});
afterAll(() => owner.end());

describe("columns", () => {
  it("are added, renamed, ordered and removed by an Administrator, and recorded", async () => {
    const board = await setUp("co-manage");
    const first = await board.column("TEXT", "Serial");
    const second = await board.column("DATE", "Due");
    await ok(updateColumn(admin, first, { name: "Serial number" }));
    await ok(updateColumn(admin, first, { name: "Serial number" }));
    await ok(moveColumn(admin, second, "up"));
    expect((await board.columns()).map((c) => [c.name, c.type])).toEqual([
      ["Due", "DATE"],
      ["Serial number", "TEXT"],
    ]);
    await ok(deleteColumn(admin, second));
    expect((await board.columns()).map((c) => c.id)).toEqual([first]);
    expect((await board.list(admin)).columns.map((c) => c.id)).toEqual([first]);

    expect(await entries(first)).toMatchObject([
      { action: "column.created", workspace_id: board.ws, after: { name: "Serial", type: "TEXT" } },
      { action: "column.updated", before: { name: "Serial" }, after: { name: "Serial number" } },
    ]);
    expect((await entries(second)).map((e) => e.action)).toEqual([
      "column.created",
      "column.updated",
      "column.deleted",
    ]);
  });

  it("refuses a name or type that is not allowed", async () => {
    const board = await setUp("co-invalid");
    for (const input of [
      { name: " ", type: "TEXT" },
      { name: "x".repeat(61), type: "TEXT" },
      { name: "F", type: "FORMULA" },
    ]) {
      expect(await createColumn(admin, board.boardId, input)).toEqual({ ok: false, code: "INVALID_INPUT" });
    }
  });

  it("are refused to everyone else", async () => {
    const board = await setUp("co-roles");
    const column = await board.column("TEXT");
    for (const who of [tina, ana]) {
      for (const work of [
        () => createColumn(who, board.boardId, { name: "No", type: "TEXT" }),
        () => updateColumn(who, column, { name: "No" }),
        () => moveColumn(who, column, "up"),
        () => deleteColumn(who, column),
      ]) {
        await expect(work()).rejects.toMatchObject({ code: "FORBIDDEN" });
      }
    }
    expect((await board.columns()).map((c) => c.name)).toEqual(["TEXT"]);
  });

  it("change nothing when the audit entry fails, or the company is archived", async () => {
    const board = await setUp("co-rollback");
    const column = await board.column("TEXT", "Keep");
    const second = await board.column("TEXT", "Second");
    const changes = [
      () => moveColumn(admin, second, "up"),
      () => createColumn(admin, board.boardId, { name: "New", type: "TEXT" }),
      () => updateColumn(admin, column, { name: "Other" }),
      () => deleteColumn(admin, column),
    ];
    audit.fails = true;
    for (const change of changes) await expect(change()).rejects.toThrow("audit is down");
    audit.fails = false;
    expect((await board.columns()).map((c) => c.name)).toEqual(["Keep", "Second"]);

    await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [board.ws]);
    for (const change of changes) expect(await change()).toEqual({ ok: false, code: "ARCHIVED" });
  });
});

describe("values", () => {
  const cases = [
    ["TEXT", "  SN-1  ", "SN-1", ["x".repeat(1001)]],
    ["NUMBER", "007.50", "7.5", ["abc", "1e5", "1".repeat(16)]],
    ["DATE", "2026-02-28", "2026-02-28", ["2026-02-30", "tomorrow"]],
    [
      "TIMELINE",
      { start: "2026-03-01", end: "2026-03-05" },
      { start: "2026-03-01", end: "2026-03-05" },
      [{ start: "2026-03-05", end: "2026-03-01" }, { start: "2026-03-05", end: "" }, "2026-03-05"],
    ],
  ] as const;

  it.each(cases)("saves, records and clears a %s", async (type, given, kept, refused) => {
    const board = await setUp(`co-${type}`);
    const column = await board.column(type, "Field");
    await ok(setValue(tina, board.ticket, column, given));
    await ok(setValue(admin, board.ticket, column, given));
    expect((await getTicket(tina, board.ticket)).values[column]).toEqual(kept);
    for (const value of refused) {
      expect(await setValue(tina, board.ticket, column, value)).toEqual({ ok: false, code: "INVALID_VALUE" });
    }
    await ok(setValue(tina, board.ticket, column, type === "TIMELINE" ? { start: "", end: "" } : ""));
    expect((await getTicket(tina, board.ticket)).values).toEqual({});

    expect((await entries(board.ticket)).slice(1)).toMatchObject([
      { action: "ticket.updated", actor_id: tina.id, before: { Field: null }, after: { Field: kept } },
      { action: "ticket.updated", before: { Field: kept }, after: { Field: null } },
    ]);
  });

  it("takes anyone with access to the company as a person, and names them to whoever sees the ticket", async () => {
    const board = await setUp("co-person");
    const column = await board.column("PERSON", "Contact");
    const offered = (await board.list(tina)).people.map((p) => p.id);
    expect(offered).toEqual(expect.arrayContaining([ana.id, bia.id, tina.id, boss.id]));
    expect(offered).not.toContain(outsider.id);
    expect((await board.list(ana)).people).toEqual([]);

    for (const person of [outsider.id, "nobody"]) {
      expect(await setValue(tina, board.ticket, column, person)).toEqual({ ok: false, code: "INVALID_VALUE" });
    }
    await ok(setValue(tina, board.ticket, column, boss.id));
    expect((await getTicket(ana, board.ticket)).values[column]).toEqual({ id: boss.id, name: boss.id });
    // Another User sees neither the ticket nor, through it, the name.
    expect(await withActor(bia, (tx) => tx.user.findUnique({ where: { id: boss.id } }))).toBeNull();
    // Someone who later leaves keeps their name, and is not offered again.
    await ok(setValue(tina, board.ticket, column, bia.id));
    await owner.query("DELETE FROM workspace_member WHERE workspace_id = $1 AND user_id = $2", [board.ws, bia.id]);
    expect((await getTicket(tina, board.ticket)).values[column]).toEqual({ id: bia.id, name: bia.id });
    await ok(setValue(tina, board.ticket, column, bia.id));
  });

  it("are read by the ticket's requester and changed only by staff", async () => {
    const board = await setUp("co-access");
    const column = await board.column("TEXT", "Field");
    await ok(setValue(tina, board.ticket, column, "seen"));
    const seen = await board.list(ana);
    expect(seen.columns).toMatchObject([{ id: column, name: "Field", type: "TEXT" }]);
    expect(seen.groups[0].tickets[0].values).toEqual({ [column]: "seen" });
    expect((await board.list(bia)).groups).toEqual([]);

    await expect(setValue(ana, board.ticket, column, "no")).rejects.toMatchObject({ code: "FORBIDDEN" });
    for (const who of [bia, outsider]) {
      await expect(setValue(who, board.ticket, column, "no")).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    expect((await getTicket(ana, board.ticket)).values).toEqual({ [column]: "seen" });
  });

  it("are refused for another board's column, and in an archived company", async () => {
    const board = await setUp("co-board");
    const other = await setUp("co-board-other");
    const foreign = await other.column("TEXT");
    const column = await board.column("TEXT");
    expect(await setValue(tina, board.ticket, foreign, "x")).toEqual({ ok: false, code: "INVALID_COLUMN" });
    await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [board.ws]);
    expect(await setValue(admin, board.ticket, column, "x")).toEqual({ ok: false, code: "ARCHIVED" });
  });

  it("change nothing when the audit entry fails", async () => {
    const board = await setUp("co-value-rollback");
    const column = await board.column("TEXT");
    await ok(setValue(tina, board.ticket, column, "old"));
    audit.fails = true;
    for (const value of ["new", ""]) {
      await expect(setValue(tina, board.ticket, column, value)).rejects.toThrow("audit is down");
    }
    audit.fails = false;
    expect((await getTicket(tina, board.ticket)).values).toEqual({ [column]: "old" });
  });

  it("are hidden, and kept, when their column is removed", async () => {
    const board = await setUp("co-removed");
    const column = await board.column("TEXT");
    await ok(setValue(tina, board.ticket, column, "kept"));
    await ok(deleteColumn(admin, column));
    for (const who of [admin, tina, ana]) expect((await getTicket(who, board.ticket)).values).toEqual({});
    expect(await setValue(tina, board.ticket, column, "x")).toEqual({ ok: false, code: "INVALID_COLUMN" });
    expect(await rows("SELECT text_value FROM ticket_value WHERE ticket_id = $1", board.ticket)).toEqual([
      { text_value: "kept" },
    ]);
  });
});
