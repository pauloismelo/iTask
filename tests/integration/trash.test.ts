import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createBoard, deleteBoard, listBoards, restoreBoard } from "@/server/boards/service";
import { createGroup, deleteGroup, getBoardSettings, restoreGroup } from "@/server/boards/settings";
import { listTrash } from "@/server/boards/trash";
import type { Actor } from "@/server/db";
import { createTicket, getTicket, listTickets } from "@/server/tickets/service";
import { createSubitem } from "@/server/tickets/subitems";
import { deleteTicket, restoreTicket } from "@/server/tickets/trash";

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
const admin = actor("tr-admin");
const ana = actor("tr-ana");
const tina = actor("tr-tina");

const rows = async (sql: string, ...values: unknown[]) => (await owner.query(sql, values)).rows;
const entries = (entityId: string) =>
  rows("SELECT * FROM audit_event WHERE entity_id = $1 ORDER BY occurred_at, id", entityId);
const actions = async (entityId: string) => (await entries(entityId)).map((e) => e.action);

async function ok<T>(promise: Promise<{ ok: true; data: T } | { ok: false; code: string }>) {
  const result = await promise;
  if (!result.ok) throw new Error(result.code);
  return result.data;
}

/** A company with a board, a second group and a ticket of Ana's with a subitem. */
async function setUp(name: string) {
  const ws = id(name);
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [ws]);
  for (const person of [ana, tina]) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, person.id]);
  }
  const boardId = (await ok(createBoard(admin, ws, { name: "Support", folderId: null }))).id;
  const later = (await ok(createGroup(admin, boardId, { name: "Later", color: "red" }))).id;
  const ticket = (await ok(createTicket(ana, boardId, { title: "Printer" }))).id;
  const sub = (await ok(createSubitem(tina, ticket, { title: "Paper" }))).id;
  const [{ group_id: intake }] = await rows("SELECT group_id FROM ticket WHERE id = $1", ticket);
  const shown = async (who: Actor) =>
    (await listTickets(who, ws, boardId)).groups
      .flatMap((g) => g.tickets)
      .flatMap((t) => [t.title, ...t.subitems.map((s) => s.title)]);
  const trash = async () => {
    const found = await listTrash(admin, ws);
    return {
      boards: found.boards.map((b) => b.id),
      groups: found.groups.map((g) => g.id),
      tickets: found.tickets.map((t) => t.id),
    };
  };
  return { ws, boardId, later, intake: intake as string, ticket, sub, shown, trash };
}
type Setup = Awaited<ReturnType<typeof setUp>>;

beforeAll(async () => {
  await owner.connect();
  for (const [person, role] of [
    [admin, "ADMIN"],
    [ana, "USER"],
    [tina, "TECHNICAL"],
  ] as const) {
    await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $1 || '@example.com', $2::"Role")`, [
      person.id,
      role,
    ]);
  }
});
afterAll(() => owner.end());

describe("deleting and restoring a ticket", () => {
  it("hides it with its subitems, and brings both back", async () => {
    const board = await setUp("tr-ticket");
    await ok(deleteTicket(admin, board.ticket));
    for (const who of [admin, tina, ana]) expect(await board.shown(who)).toEqual([]);
    for (const who of [tina, ana])
      await expect(getTicket(who, board.ticket)).rejects.toMatchObject({ code: "NOT_FOUND" });
    // The subitem comes back with its ticket, so only the ticket is listed.
    expect((await board.trash()).tickets).toEqual([board.ticket]);

    await ok(restoreTicket(admin, board.ticket));
    await ok(restoreTicket(admin, board.ticket));
    expect(await board.shown(ana)).toEqual(["Printer", "Paper"]);
    expect((await board.trash()).tickets).toEqual([]);
    expect((await actions(board.ticket)).filter((a) => a !== "access.denied")).toEqual([
      "ticket.created",
      "ticket.deleted",
      "ticket.restored",
    ]);
  });

  it("deletes a subitem on its own, and restores it only under a live ticket", async () => {
    const board = await setUp("tr-sub");
    await ok(deleteTicket(admin, board.sub));
    expect(await board.shown(admin)).toEqual(["Printer"]);
    expect((await board.trash()).tickets).toEqual([board.sub]);

    await ok(deleteTicket(admin, board.ticket));
    expect((await board.trash()).tickets).toEqual([board.ticket]);
    expect(await restoreTicket(admin, board.sub)).toEqual({ ok: false, code: "PARENT_DELETED" });
    await ok(restoreTicket(admin, board.ticket));
    // Deleted before its ticket was, so it stays deleted.
    expect(await board.shown(admin)).toEqual(["Printer"]);
    await ok(restoreTicket(admin, board.sub));
    expect(await board.shown(admin)).toEqual(["Printer", "Paper"]);
  });
});

describe("restoring a board", () => {
  it("brings it back with its tickets, unless its name was taken", async () => {
    const board = await setUp("tr-board");
    await ok(deleteBoard(admin, board.boardId));
    expect(await board.trash()).toEqual({ boards: [board.boardId], groups: [], tickets: [] });
    expect(await restoreTicket(admin, board.ticket)).toEqual({ ok: true, data: { id: board.ticket } });

    const second = (await ok(createBoard(admin, board.ws, { name: "support", folderId: null }))).id;
    expect(await restoreBoard(admin, board.boardId)).toEqual({ ok: false, code: "NAME_TAKEN" });
    await ok(deleteBoard(admin, second));
    await ok(restoreBoard(admin, board.boardId));
    expect((await listBoards(ana, board.ws)).boards.map((b) => b.id)).toEqual([board.boardId]);
    expect(await board.shown(ana)).toEqual(["Printer", "Paper"]);
    expect(await actions(board.boardId)).toEqual(["board.created", "board.deleted", "board.restored"]);
  });
});

describe("restoring a group", () => {
  it("brings it back empty, after the others", async () => {
    const board = await setUp("tr-group");
    await ok(deleteGroup(admin, board.intake, board.later));
    expect((await board.trash()).groups).toEqual([board.intake]);
    await ok(restoreGroup(admin, board.intake));
    await ok(restoreGroup(admin, board.intake));

    const { groups } = await getBoardSettings(admin, board.ws, board.boardId);
    expect(groups.map((g) => [g.id, g.inUse])).toEqual([
      [board.later, 2],
      [board.intake, 0],
    ]);
    expect(await actions(board.intake)).toEqual(["group.deleted", "group.restored"]);
  });
});

const changes = [
  ["deleting a ticket", (b: Setup, who: Actor) => deleteTicket(who, b.ticket), async () => {}],
  [
    "restoring a ticket",
    (b: Setup, who: Actor) => restoreTicket(who, b.ticket),
    (b: Setup) => ok(deleteTicket(admin, b.ticket)),
  ],
  [
    "restoring a board",
    (b: Setup, who: Actor) => restoreBoard(who, b.boardId),
    (b: Setup) => ok(deleteBoard(admin, b.boardId)),
  ],
  [
    "restoring a group",
    (b: Setup, who: Actor) => restoreGroup(who, b.later),
    (b: Setup) => ok(deleteGroup(admin, b.later)),
  ],
] as const;
const state = (b: Setup) =>
  rows(
    `SELECT b.deleted_at AS board, g.deleted_at AS "group", t.deleted_at AS ticket
     FROM board b, board_group g, ticket t WHERE b.id = $1 AND g.id = $2 AND t.id = $3`,
    b.boardId,
    b.later,
    b.ticket,
  );

describe.each(changes)("%s", (name, change, prepare) => {
  it("is for Administrators, needs its audit entry, and an open company", async () => {
    const board = await setUp(`tr-${name.replaceAll(" ", "-")}`);
    await prepare(board);
    const before = await state(board);
    for (const who of [tina, ana]) await expect(change(board, who)).rejects.toThrow("Access denied");
    audit.fails = true;
    await expect(change(board, admin)).rejects.toThrow("audit is down");
    audit.fails = false;
    expect(await state(board)).toEqual(before);

    await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [board.ws]);
    expect(await change(board, admin)).toEqual({ ok: false, code: "ARCHIVED" });
    expect(await state(board)).toEqual(before);
  });
});

describe("the trash", () => {
  it("is for Administrators, and keeps to its company", async () => {
    const one = await setUp("tr-one");
    const two = await setUp("tr-two");
    await ok(deleteTicket(admin, one.ticket));
    expect((await two.trash()).tickets).toEqual([]);
    for (const who of [tina, ana]) await expect(listTrash(who, one.ws)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
