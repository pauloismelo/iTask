import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createColumn } from "@/server/boards/columns";
import { createBoard } from "@/server/boards/service";
import { createGroup, deleteGroup } from "@/server/boards/settings";
import type { Actor } from "@/server/db";
import { createTicket, getTicket, listTickets } from "@/server/tickets/service";
import { createSubitem } from "@/server/tickets/subitems";
import { setValue } from "@/server/tickets/values";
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
const admin = actor("su-admin");
const ana = actor("su-ana");
const bia = actor("su-bia");
const tina = actor("su-tina");
const theo = actor("su-theo");
const outsider = actor("su-outsider");

const rows = async (sql: string, ...values: unknown[]) => (await owner.query(sql, values)).rows;
const entries = (entityId: string) =>
  rows("SELECT * FROM audit_event WHERE entity_id = $1 ORDER BY occurred_at, id", entityId);

async function ok<T>(promise: Promise<{ ok: true; data: T } | { ok: false; code: string }>) {
  const result = await promise;
  if (!result.ok) throw new Error(result.code);
  return result.data;
}

/** A company with a board, a second group and a ticket of Ana's. */
async function setUp(name: string) {
  const ws = id(name);
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [ws]);
  for (const person of [ana, bia, tina, theo]) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, person.id]);
  }
  const boardId = (await ok(createBoard(admin, ws, { name: "Support", folderId: null }))).id;
  const later = (await ok(createGroup(admin, boardId, { name: "Later", color: "red" }))).id;
  const ticket = (await ok(createTicket(ana, boardId, { title: "Printer" }))).id;
  const row = async (ticketId: string) => (await rows("SELECT * FROM ticket WHERE id = $1", ticketId))[0];
  const sub = async (title = "Order paper") => (await ok(createSubitem(tina, ticket, { title }))).id;
  const listed = async (who: Actor) =>
    (await listTickets(who, ws, boardId)).groups.flatMap((g) => g.tickets).flatMap((t) => t.subitems);
  return { ws, boardId, later, ticket, row, sub, listed };
}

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

describe("adding a subitem", () => {
  it("puts it under its ticket, in the same group, as New, and records it", async () => {
    const board = await setUp("su-create");
    await ok(moveTicket(tina, board.ticket, board.later));
    const made = await ok(createSubitem(tina, board.ticket, { title: "  Order paper  " }));
    await ok(createSubitem(admin, board.ticket, { title: "Check the tray", priority: "HIGH" }));

    const parent = await board.row(board.ticket);
    expect(await board.row(made.id)).toMatchObject({
      parent_id: board.ticket,
      group_id: board.later,
      status_id: parent.status_id,
      title: "Order paper",
      priority: "MEDIUM",
      requester_id: tina.id,
      assignee_id: null,
    });
    expect((await getTicket(tina, board.ticket)).subitems).toMatchObject([
      { id: made.id, number: 2, title: "Order paper" },
      { number: 3, title: "Check the tray", priority: "HIGH" },
    ]);
    expect((await board.listed(admin)).map((s) => s.title)).toEqual(["Order paper", "Check the tray"]);
    expect(await entries(made.id)).toMatchObject([
      {
        action: "ticket.created",
        actor_id: tina.id,
        workspace_id: board.ws,
        after: { number: 2, title: "Order paper", priority: "MEDIUM", groupId: board.later },
        metadata: { boardId: board.boardId, parentId: board.ticket },
      },
    ]);
  });

  it("is for staff, one level deep, with a title", async () => {
    const board = await setUp("su-refused");
    const sub = await board.sub();
    await expect(createSubitem(ana, board.ticket, { title: "No" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    for (const who of [bia, outsider]) {
      await expect(createSubitem(who, board.ticket, { title: "No" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    await expect(createSubitem(tina, sub, { title: "Deeper" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    for (const input of [{ title: " " }, { title: "x".repeat(201) }, { title: "t", assigneeId: tina.id }]) {
      expect(await createSubitem(tina, board.ticket, input)).toEqual({ ok: false, code: "INVALID_INPUT" });
    }
    expect((await board.listed(admin)).map((s) => s.id)).toEqual([sub]);
  });

  it("adds nothing when the audit entry fails, or the company is archived", async () => {
    const board = await setUp("su-rollback");
    audit.fails = true;
    await expect(createSubitem(tina, board.ticket, { title: "No" })).rejects.toThrow("audit is down");
    audit.fails = false;
    expect(await board.listed(admin)).toEqual([]);

    await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [board.ws]);
    expect(await createSubitem(admin, board.ticket, { title: "No" })).toEqual({ ok: false, code: "ARCHIVED" });
  });
});

describe("working a subitem", () => {
  it("follows the same taking and assigning rules", async () => {
    const board = await setUp("su-take");
    const sub = await board.sub();
    await ok(takeTicket(tina, sub));
    expect(await takeTicket(theo, sub)).toEqual({ ok: false, code: "ALREADY_TAKEN" });
    await expect(assignTicket(theo, sub, theo.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await ok(assignTicket(admin, sub, theo.id));
    expect(await board.row(sub)).toMatchObject({ assignee_id: theo.id });
    // The ticket itself is still free.
    expect(await board.row(board.ticket)).toMatchObject({ assignee_id: null });
  });

  it("has a title, status and priority to edit, and nothing else", async () => {
    const board = await setUp("su-edit");
    const sub = await board.sub();
    const column = (await ok(createColumn(admin, board.boardId, { name: "Serial", type: "TEXT" }))).id;
    await ok(updateTicket(tina, sub, { title: "Order A4", priority: "LOW" }));
    expect(await updateTicket(tina, sub, { description: "No" })).toEqual({ ok: false, code: "INVALID_INPUT" });
    expect(await setValue(tina, sub, column, "No")).toEqual({ ok: false, code: "INVALID_INPUT" });
    await expect(moveTicket(tina, sub, board.later)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await board.row(sub)).toMatchObject({ title: "Order A4", priority: "LOW", description: "" });
  });

  it("goes where its ticket goes", async () => {
    const board = await setUp("su-move");
    const sub = await board.sub();
    await ok(moveTicket(tina, board.ticket, board.later));
    expect(await board.row(sub)).toMatchObject({ group_id: board.later });

    const [{ group_id: intake }] = await rows(
      "SELECT id AS group_id FROM board_group WHERE board_id = $1 AND position = 0",
      board.boardId,
    );
    await ok(deleteGroup(admin, board.later, intake));
    expect(await board.row(sub)).toMatchObject({ group_id: intake });
  });
});

describe("seeing subitems", () => {
  it("shows a User those of their own tickets, which they cannot change", async () => {
    const board = await setUp("su-read");
    const sub = await board.sub();
    await ok(takeTicket(tina, sub));
    expect(await board.listed(ana)).toMatchObject([{ id: sub, assignee: { id: tina.id, name: tina.id } }]);
    expect((await getTicket(ana, board.ticket)).subitems).toMatchObject([{ id: sub }]);
    await expect(updateTicket(ana, sub, { title: "No" })).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect(await board.listed(bia)).toEqual([]);
    await expect(getTicket(bia, sub)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateTicket(bia, sub, { title: "No" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("hides them, from everyone, with a deleted ticket", async () => {
    const board = await setUp("su-deleted");
    const sub = await board.sub();
    await owner.query("UPDATE ticket SET deleted_at = now() WHERE id = $1", [board.ticket]);
    for (const who of [ana, tina, admin]) expect(await board.listed(who)).toEqual([]);
    for (const who of [tina, admin]) {
      await expect(updateTicket(who, sub, { title: "No" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    await expect(createSubitem(admin, board.ticket, { title: "No" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
