import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createBoard, deleteBoard } from "@/server/boards/service";
import { createGroup, deleteGroup } from "@/server/boards/settings";
import type { Actor } from "@/server/db";
import { createTicket, getTicket, listTickets } from "@/server/tickets/service";
import { assignTicket, moveTicket, takeTicket, updateTicket } from "@/server/tickets/work";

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
const admin = actor("tk-admin");
const ana = actor("tk-ana");
const bia = actor("tk-bia");
const tina = actor("tk-tina");
const theo = actor("tk-theo");
const outsider = actor("tk-outsider");

const rows = async (sql: string, ...values: unknown[]) => (await owner.query(sql, values)).rows;
const entries = (entityId: string) =>
  rows("SELECT * FROM audit_event WHERE entity_id = $1 ORDER BY occurred_at, id", entityId);

async function ok<T>(promise: Promise<{ ok: true; data: T } | { ok: false; code: string }>) {
  const result = await promise;
  if (!result.ok) throw new Error(result.code);
  return result.data;
}

/** A company with two Users and a Technical, and one board with a second group. */
async function setUp(name: string) {
  const ws = id(name);
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [ws]);
  for (const person of [ana, bia, tina, theo]) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, person.id]);
  }
  const boardId = (await ok(createBoard(admin, ws, { name: "Support", folderId: null }))).id;
  const later = (await ok(createGroup(admin, boardId, { name: "Later", color: "red" }))).id;
  const [{ id: intake }] = await rows("SELECT id FROM board_group WHERE board_id = $1 AND position = 0", boardId);
  const [{ id: newStatus }] = await rows(
    "SELECT id FROM board_status WHERE board_id = $1 AND meaning = 'NEW'",
    boardId,
  );
  const create = (who: Actor, input: Record<string, unknown> = {}) =>
    createTicket(who, boardId, { title: "Printer", ...input });
  const list = (who: Actor) => listTickets(who, ws, boardId);
  return { ws, boardId, intake: intake as string, later, newStatus: newStatus as string, create, list };
}
const titles = (board: { groups: { tickets: { title: string }[] }[] }) =>
  board.groups.flatMap((g) => g.tickets.map((t) => t.title));

beforeAll(async () => {
  await owner.connect();
  for (const [person, role] of [
    [admin, "ADMIN"],
    [ana, "USER"],
    [bia, "USER"],
    [tina, "TECHNICAL"],
    [theo, "TECHNICAL"],
    [outsider, "TECHNICAL"],
  ] as const) {
    await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $1 || '@example.com', $2::"Role")`, [
      person.id,
      role,
    ]);
  }
});
afterAll(() => owner.end());

describe("creating a ticket", () => {
  it("puts a User's ticket in the first group with the first New status, and records it", async () => {
    const board = await setUp("tk-user");
    const made = await ok(
      board.create(ana, { title: "  Printer  ", description: "No paper", priority: "HIGH", groupId: board.later }),
    );

    expect(await getTicket(ana, made.id)).toMatchObject({
      number: 1,
      title: "Printer",
      description: "No paper",
      priority: "HIGH",
      groupId: board.intake,
      statusId: board.newStatus,
      requester: { id: ana.id, name: ana.id },
      assignee: null,
    });
    expect(await entries(made.id)).toMatchObject([
      {
        action: "ticket.created",
        actor_id: ana.id,
        workspace_id: board.ws,
        after: {
          number: 1,
          title: "Printer",
          description: "No paper",
          priority: "HIGH",
          groupId: board.intake,
          statusId: board.newStatus,
        },
      },
    ]);
  });

  it("lets a Technical and an Administrator choose the group, with Medium by default", async () => {
    const board = await setUp("tk-staff");
    for (const who of [tina, admin]) {
      const made = await ok(board.create(who, { groupId: board.later }));
      expect(await getTicket(who, made.id)).toMatchObject({ groupId: board.later, priority: "MEDIUM" });
    }
    expect(await board.create(tina, { groupId: "nowhere" })).toEqual({ ok: false, code: "INVALID_GROUP" });
  });

  it("numbers per company", async () => {
    const [one, two] = [await setUp("tk-one"), await setUp("tk-two")];
    const numbers = [];
    for (const board of [one, one, two]) numbers.push((await ok(board.create(ana))).number);
    expect(numbers).toEqual([1, 2, 1]);
  });

  it.each([
    ["no title", { title: "  " }],
    ["a long title", { title: "x".repeat(201) }],
    ["a long description", { description: "x".repeat(10_001) }],
    ["an unknown priority", { priority: "URGENT" }],
  ])("refuses %s", async (_, input) => {
    const board = await setUp(`tk-invalid-${randomUUID().slice(0, 4)}`);
    expect(await board.create(ana, input)).toEqual({ ok: false, code: "INVALID_INPUT" });
  });

  it("refuses someone outside the company and records it", async () => {
    const board = await setUp("tk-outside");
    await expect(board.create(outsider)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await entries(board.boardId)).at(-1)).toMatchObject({ action: "access.denied", actor_id: outsider.id });
  });

  it("creates nothing, and uses no number, when the audit entry fails", async () => {
    const board = await setUp("tk-rollback");
    audit.fails = true;
    await expect(board.create(ana)).rejects.toThrow("audit is down");
    audit.fails = false;
    expect(await rows("SELECT 1 FROM ticket WHERE workspace_id = $1", board.ws)).toEqual([]);
    expect((await ok(board.create(ana))).number).toBe(1);
  });

  it("refuses an archived company and a deleted board", async () => {
    const board = await setUp("tk-archived");
    await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [board.ws]);
    expect(await board.create(admin)).toEqual({ ok: false, code: "ARCHIVED" });
    await expect(board.create(ana)).rejects.toMatchObject({ code: "NOT_FOUND" });

    const gone = await setUp("tk-gone");
    await ok(deleteBoard(admin, gone.boardId));
    await expect(gone.create(admin)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("never lands in a group deleted at the same moment", async () => {
    const board = await setUp("tk-race");
    let group = board.later;
    for (let round = 0; round < 10; round++) {
      await Promise.allSettled([board.create(tina, { groupId: group }), deleteGroup(admin, group, board.intake)]);
      group = (await ok(createGroup(admin, board.boardId, { name: "Again", color: "red" }))).id;
    }
    const lost = await rows(
      `SELECT 1 FROM ticket t JOIN board_group g ON g.id = t.group_id
       WHERE t.board_id = $1 AND g.deleted_at IS NOT NULL`,
      board.boardId,
    );
    expect(lost).toEqual([]);
  });
});

describe("reading tickets", () => {
  it("shows a User only their own, in the groups that hold them", async () => {
    const board = await setUp("tk-read");
    await ok(board.create(ana, { title: "ana's" }));
    await ok(board.create(bia, { title: "bia's" }));
    await ok(board.create(tina, { title: "tina's", groupId: board.later }));

    const seen = await board.list(ana);
    expect(seen.groups.map((g) => g.id)).toEqual([board.intake]);
    expect(titles(seen)).toEqual(["ana's"]);
    expect(titles(await board.list(tina))).toEqual(["ana's", "bia's", "tina's"]);
    expect((await board.list(admin)).groups.map((g) => g.id)).toEqual([board.intake, board.later]);
    expect((await board.list(tina)).statuses).toHaveLength(5);
    expect(seen.board).toMatchObject({ name: "Support", timeZone: "UTC", archived: false });
  });

  it("answers 404 for another User's ticket and records it", async () => {
    const board = await setUp("tk-other");
    const made = await ok(board.create(bia));
    for (const who of [ana, outsider]) {
      await expect(getTicket(who, made.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    expect((await entries(made.id)).slice(1).map((e) => e.action)).toEqual(["access.denied", "access.denied"]);
    await expect(listTickets(outsider, board.ws, board.boardId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("names the Administrator, and someone who has since left, on a ticket the User sees", async () => {
    const board = await setUp("tk-names");
    const made = await ok(board.create(ana));
    await owner.query("UPDATE ticket SET assignee_id = $1 WHERE id = $2", [admin.id, made.id]);
    expect((await getTicket(ana, made.id)).assignee).toEqual({ id: admin.id, name: admin.id });

    await owner.query("UPDATE ticket SET assignee_id = $1 WHERE id = $2", [tina.id, made.id]);
    await owner.query("DELETE FROM workspace_member WHERE workspace_id = $1 AND user_id = $2", [board.ws, tina.id]);
    expect((await getTicket(ana, made.id)).assignee).toEqual({ id: tina.id, name: tina.id });
  });

  it("does not name an Administrator who appears on no ticket the User sees", async () => {
    const board = await setUp("tk-hidden");
    await ok(board.create(ana));
    const { withActor } = await import("@/server/db");
    expect(await withActor(ana, (tx) => tx.user.findUnique({ where: { id: admin.id } }))).toBeNull();
  });
});

/** A company with one ticket of Ana's, to work on. */
async function withTicket(name: string) {
  const board = await setUp(name);
  const { id: ticket } = await ok(board.create(ana));
  const [{ id: resolved }] = await rows(
    "SELECT id FROM board_status WHERE board_id = $1 AND meaning = 'RESOLVED'",
    board.boardId,
  );
  const row = async () => (await rows("SELECT * FROM ticket WHERE id = $1", ticket))[0];
  const after = async () => (await entries(ticket)).slice(1);
  return { ...board, ticket, resolved: resolved as string, row, after };
}
type Board = Awaited<ReturnType<typeof withTicket>>;

const changes = [
  ["editing", (b: Board, who: Actor) => updateTicket(who, b.ticket, { title: "Changed" })],
  ["moving", (b: Board, who: Actor) => moveTicket(who, b.ticket, b.later)],
  ["taking", (b: Board, who: Actor) => takeTicket(who, b.ticket)],
  ["assigning", (b: Board, who: Actor) => assignTicket(who, b.ticket, theo.id)],
] as const;

describe.each(changes)("%s a ticket", (name, change) => {
  it("is refused to a User, on their own ticket and on another's, and to an outsider", async () => {
    const board = await withTicket(`tk-no-${name}`);
    await expect(change(board, ana)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(change(board, bia)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(change(board, outsider)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await board.after()).map((e) => e.action)).toEqual(["access.denied", "access.denied", "access.denied"]);
    expect(await board.row()).toMatchObject({ title: "Printer", group_id: board.intake, assignee_id: null });
  });

  it("changes nothing when the audit entry fails", async () => {
    const board = await withTicket(`tk-back-${name}`);
    const before = await board.row();
    audit.fails = true;
    await expect(change(board, admin)).rejects.toThrow("audit is down");
    audit.fails = false;
    expect(await board.row()).toEqual(before);
  });

  it("is refused in an archived company", async () => {
    const board = await withTicket(`tk-shut-${name}`);
    await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [board.ws]);
    expect(await change(board, admin)).toEqual({ ok: false, code: "ARCHIVED" });
    await expect(change(board, tina)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("working a ticket", () => {
  it("edits fields and records only what changed", async () => {
    const board = await withTicket("tk-edit");
    await ok(updateTicket(tina, board.ticket, { title: " New title ", priority: "MEDIUM", statusId: board.resolved }));
    await ok(updateTicket(admin, board.ticket, { description: "Fixed", priority: "LOW" }));
    await ok(updateTicket(admin, board.ticket, { priority: "LOW" }));

    expect(await board.row()).toMatchObject({
      title: "New title",
      description: "Fixed",
      priority: "LOW",
      status_id: board.resolved,
    });
    expect(await board.after()).toMatchObject([
      {
        action: "ticket.updated",
        actor_id: tina.id,
        workspace_id: board.ws,
        before: { title: "Printer", statusId: board.newStatus },
        after: { title: "New title", statusId: board.resolved },
      },
      { before: { description: "", priority: "MEDIUM" }, after: { description: "Fixed", priority: "LOW" } },
    ]);
  });

  it("refuses values that are not allowed", async () => {
    const board = await withTicket("tk-bad");
    const other = await withTicket("tk-bad-other");
    for (const input of [{}, { title: " " }, { title: "x".repeat(201) }, { priority: "URGENT" }, { number: 9 }]) {
      expect(await updateTicket(tina, board.ticket, input)).toEqual({ ok: false, code: "INVALID_INPUT" });
    }
    expect(await updateTicket(tina, board.ticket, { statusId: other.resolved })).toEqual({
      ok: false,
      code: "INVALID_STATUS",
    });
    expect(await moveTicket(tina, board.ticket, other.later)).toEqual({ ok: false, code: "INVALID_GROUP" });
    expect(await board.after()).toEqual([]);
  });

  it("moves between groups and records it", async () => {
    const board = await withTicket("tk-move");
    await ok(moveTicket(tina, board.ticket, board.later));
    await ok(moveTicket(tina, board.ticket, board.later));
    expect(await board.row()).toMatchObject({ group_id: board.later });
    expect(await board.after()).toMatchObject([
      { action: "ticket.moved", before: { groupId: board.intake }, after: { groupId: board.later } },
    ]);
  });

  it("lets a Technical take a free ticket, and tells the next one it is taken", async () => {
    const board = await withTicket("tk-take");
    await ok(takeTicket(tina, board.ticket));
    await ok(takeTicket(tina, board.ticket));
    for (const who of [theo, admin]) {
      expect(await takeTicket(who, board.ticket)).toEqual({ ok: false, code: "ALREADY_TAKEN" });
    }
    expect(await board.after()).toMatchObject([
      { action: "ticket.taken", actor_id: tina.id, before: { assigneeId: null }, after: { assigneeId: tina.id } },
    ]);
  });

  it("gives one winner when two take at the same moment", async () => {
    const board = await withTicket("tk-take-race");
    for (let round = 0; round < 10; round++) {
      await owner.query("UPDATE ticket SET assignee_id = NULL WHERE id = $1", [board.ticket]);
      const results = await Promise.all([takeTicket(tina, board.ticket), takeTicket(theo, board.ticket)]);
      expect(results.map((r) => (r.ok ? "won" : r.code)).sort()).toEqual(["ALREADY_TAKEN", "won"]);
      expect((await board.row()).assignee_id).toBe(results[0].ok ? tina.id : theo.id);
    }
    expect(await board.after()).toHaveLength(10);
  });

  it("lets only an Administrator assign, reassign and unassign", async () => {
    const board = await withTicket("tk-assign");
    await expect(assignTicket(tina, board.ticket, tina.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    for (const person of [tina.id, admin.id, null]) await ok(assignTicket(admin, board.ticket, person));
    for (const person of [ana.id, outsider.id, "nobody"]) {
      expect(await assignTicket(admin, board.ticket, person)).toEqual({ ok: false, code: "INVALID_ASSIGNEE" });
    }
    expect((await board.after()).slice(1)).toMatchObject([
      { action: "ticket.assigned", before: { assigneeId: null }, after: { assigneeId: tina.id } },
      { before: { assigneeId: tina.id }, after: { assigneeId: admin.id } },
      { before: { assigneeId: admin.id }, after: { assigneeId: null } },
    ]);
  });

  it("offers an Administrator the people who can hold a ticket, and nobody else the list", async () => {
    const board = await withTicket("tk-people");
    const ids = (await board.list(admin)).assignees.map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining([admin.id, tina.id, theo.id]));
    expect(ids).not.toContain(ana.id);
    expect(ids).not.toContain(outsider.id);
    for (const who of [tina, ana]) expect((await board.list(who)).assignees).toEqual([]);
  });
});
