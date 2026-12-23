// Isolation of boards and tickets, enforced by the database whatever a service does. Real Postgres.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authDb, type Actor, type Tx, withActor } from "@/server/db";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const id = (name: string) => `${name}-${run}`;
const actor = (name: string): Actor => ({ id: id(name), meta: {} });
const admin = actor("bi-admin");
const ana = actor("bi-ana"); // User of company A
const bia = actor("bi-bia"); // another User of company A
const tina = actor("bi-tina"); // Technical of company A
const tom = actor("bi-tom"); // Technical of company A
const boris = actor("bi-boris"); // Technical of company B

const [A, B, OLD] = [id("bi-a"), id("bi-b"), id("bi-old")];

async function company(ws: string, archived = false) {
  await owner.query("INSERT INTO workspace (id, name, time_zone, archived_at) VALUES ($1, $1, 'UTC', $2)", [
    ws,
    archived ? new Date() : null,
  ]);
}

/** A board with two groups, a New and a Resolved status, and one Text column. */
async function board(ws: string, name: string) {
  const b = id(name);
  await owner.query("INSERT INTO board (id, workspace_id, name, position) VALUES ($1, $2, $1, 0)", [b, ws]);
  for (const [group, position] of [
    ["intake", 0],
    ["later", 1],
  ]) {
    await owner.query(
      "INSERT INTO board_group (id, workspace_id, board_id, name, color, position) VALUES ($1, $2, $3, $1, 'blue', $4)",
      [`${b}-${group}`, ws, b, position],
    );
  }
  for (const [status, meaning, position] of [
    ["new", "NEW", 0],
    ["done", "RESOLVED", 1],
  ]) {
    await owner.query(
      `INSERT INTO board_status (id, workspace_id, board_id, name, color, meaning, position)
       VALUES ($1, $2, $3, $1, 'gray', $4::"StatusMeaning", $5)`,
      [`${b}-${status}`, ws, b, meaning, position],
    );
  }
  await owner.query(
    `INSERT INTO board_column (id, workspace_id, board_id, name, type, position)
     VALUES ($1, $2, $3, 'Notes', 'TEXT', 0)`,
    [`${b}-notes`, ws, b],
  );
  return b;
}

async function ticket(name: string, ws: string, b: string, requester: Actor, extra: { parent?: string } = {}) {
  await owner.query(
    `INSERT INTO ticket (id, workspace_id, board_id, group_id, status_id, requester_id, parent_id, title)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $1)`,
    [id(name), ws, b, `${b}-intake`, `${b}-new`, requester.id, extra.parent ? id(extra.parent) : null],
  );
  await owner.query(
    "INSERT INTO ticket_value (ticket_id, column_id, workspace_id, board_id, text_value) VALUES ($1, $2, $3, $4, 'x')",
    [id(name), `${b}-notes`, ws, b],
  );
}

/** The fields a new ticket needs, as a service would send them. */
function newTicket(who: Actor, changes: Record<string, unknown> = {}) {
  const b = id("bi-board");
  return {
    workspaceId: A,
    boardId: b,
    groupId: `${b}-intake`,
    statusId: `${b}-new`,
    requesterId: who.id,
    title: "new",
    ...changes,
  };
}

const create = (who: Actor, changes?: Record<string, unknown>) =>
  withActor(who, (tx) => tx.ticket.create({ data: newTicket(who, changes) }));
const change = (who: Actor, name: string, data: Parameters<Tx["ticket"]["updateMany"]>[0]["data"]) =>
  withActor(who, (tx) => tx.ticket.updateMany({ where: { id: id(name) }, data })).then((r) => r.count);
const titles = async (who: Actor) =>
  (await withActor(who, (tx) => tx.ticket.findMany({ where: { id: { endsWith: run } } })))
    .map((t) => t.id.replace(`-${run}`, ""))
    .filter((name) => name.startsWith("bi-t-"))
    .sort();

beforeAll(async () => {
  await owner.connect();
  for (const [who, role] of [
    [admin, "ADMIN"],
    [ana, "USER"],
    [bia, "USER"],
    [tina, "TECHNICAL"],
    [tom, "TECHNICAL"],
    [boris, "TECHNICAL"],
  ] as const) {
    await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $1 || '@example.com', $2::"Role")`, [
      who.id,
      role,
    ]);
  }
  await company(A);
  await company(B);
  await company(OLD);
  for (const [ws, who] of [
    [A, ana],
    [A, bia],
    [A, tina],
    [A, tom],
    [B, boris],
    [OLD, ana],
    [OLD, tina],
  ] as const) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, who.id]);
  }
  const a = await board(A, "bi-board");
  await board(A, "bi-second");
  const b = await board(B, "bi-board-b");
  const old = await board(OLD, "bi-board-old");
  await ticket("bi-t-ana", A, a, ana);
  await ticket("bi-t-ana-sub", A, a, tina, { parent: "bi-t-ana" });
  await ticket("bi-t-bia", A, a, bia);
  await ticket("bi-t-b", B, b, boris);
  await ticket("bi-t-old", OLD, old, ana);
  await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [OLD]);
});
afterAll(async () => {
  await owner.end();
  await authDb.$disconnect();
});

describe("who sees which tickets", () => {
  it("shows a User only their own tickets and the subitems of those", async () => {
    expect(await titles(ana)).toEqual(["bi-t-ana", "bi-t-ana-sub"]);
    expect(await titles(bia)).toEqual(["bi-t-bia"]);
  });
  it("shows a Technical every ticket of their companies, and no other company's", async () => {
    expect(await titles(tina)).toEqual(["bi-t-ana", "bi-t-ana-sub", "bi-t-bia"]);
    expect(await titles(boris)).toEqual(["bi-t-b"]);
  });
  it("shows an Administrator everything, archived companies included", async () => {
    expect(await titles(admin)).toEqual(["bi-t-ana", "bi-t-ana-sub", "bi-t-b", "bi-t-bia", "bi-t-old"]);
  });
  it("shows a User only the groups that hold their tickets", async () => {
    const groups = await withActor(ana, (tx) => tx.boardGroup.findMany({ where: { boardId: id("bi-board") } }));
    expect(groups.map((g) => g.id)).toEqual([`${id("bi-board")}-intake`]);
  });
  it("shows a User the values of their own tickets only", async () => {
    const values = await withActor(ana, (tx) => tx.ticketValue.findMany({ where: { boardId: id("bi-board") } }));
    expect(values.map((v) => v.ticketId).sort()).toEqual([id("bi-t-ana"), id("bi-t-ana-sub")]);
  });
  it("hides another company's boards, statuses and columns", async () => {
    const found = await withActor(boris, async (tx) => [
      await tx.board.count({ where: { workspaceId: A } }),
      await tx.boardStatus.count({ where: { workspaceId: A } }),
      await tx.boardColumn.count({ where: { workspaceId: A } }),
      await tx.boardGroup.count({ where: { workspaceId: A } }),
    ]);
    expect(found).toEqual([0, 0, 0, 0]);
  });
  it("shows nothing to an unknown person", async () => {
    expect(await titles({ id: "", meta: {} })).toEqual([]);
  });
});

describe("creating tickets", () => {
  it("numbers tickets per company, even when created at the same moment", async () => {
    const made = await Promise.all(Array.from({ length: 8 }, () => create(tina)));
    const numbers = made.map((t) => t.number).sort((x, y) => x - y);
    expect(numbers).toEqual(Array.from({ length: 8 }, (_, i) => numbers[0] + i));

    const first = await owner.query("SELECT number FROM ticket WHERE id = $1", [id("bi-t-b")]);
    expect(first.rows[0].number).toBe(1);
  });
  it("ignores a number sent by the caller", async () => {
    expect((await create(ana, { number: 9999 })).number).not.toBe(9999);
  });
  it("lets a User create in the intake group with the first New status", async () => {
    await expect(create(ana, { title: "mine", priority: "HIGH" })).resolves.toMatchObject({ requesterId: ana.id });
  });
  it.each([
    ["in the name of someone else", { requesterId: bia.id }],
    ["in another group", { groupId: `${id("bi-board")}-later` }],
    ["with another status", { statusId: `${id("bi-board")}-done` }],
    ["with an assignee", { assigneeId: tina.id }],
    ["as a subitem", { parentId: id("bi-t-ana") }],
    ["already deleted", { deletedAt: new Date() }],
  ])("stops a User from creating a ticket %s", async (_, changes) => {
    await expect(create(ana, changes)).rejects.toThrow();
  });
  it("stops people from creating in another company", async () => {
    await expect(create(boris)).rejects.toThrow();
  });
  it("stops everyone from creating in an archived company", async () => {
    const b = id("bi-board-old");
    const inOld = { workspaceId: OLD, boardId: b, groupId: `${b}-intake`, statusId: `${b}-new` };
    for (const who of [ana, tina, admin]) await expect(create(who, inOld)).rejects.toThrow();
  });
});

describe("changing tickets", () => {
  it("stops a User from changing even their own ticket", async () => {
    expect(await change(ana, "bi-t-ana", { title: "changed" })).toBe(0);
  });
  it("lets a Technical edit, but not another company's ticket", async () => {
    expect(await change(tina, "bi-t-bia", { priority: "LOW" })).toBe(1);
    expect(await change(tina, "bi-t-b", { priority: "LOW" })).toBe(0);
  });
  it("lets a Technical take an unassigned ticket only for themselves", async () => {
    await expect(change(tina, "bi-t-bia", { assigneeId: tom.id })).rejects.toThrow();
    expect(await change(tina, "bi-t-bia", { assigneeId: tina.id })).toBe(1);
    await expect(change(tom, "bi-t-bia", { assigneeId: tom.id })).rejects.toThrow();
    await expect(change(tina, "bi-t-bia", { assigneeId: null })).rejects.toThrow();
  });
  it("lets an Administrator reassign", async () => {
    expect(await change(admin, "bi-t-bia", { assigneeId: tom.id })).toBe(1);
  });
  it.each([
    ["a User", ana],
    ["a Technical of another company", boris],
  ])("never accepts %s as assignee", async (_, who) => {
    await expect(change(admin, "bi-t-ana", { assigneeId: who.id })).rejects.toThrow();
  });
  it("lets only an Administrator delete, restore, and hides what was deleted from others", async () => {
    await expect(change(tina, "bi-t-ana", { deletedAt: new Date() })).rejects.toThrow();

    expect(await change(admin, "bi-t-ana", { deletedAt: new Date() })).toBe(1);
    expect(await titles(ana)).toEqual([]);
    expect(await titles(tina)).toEqual(["bi-t-bia"]);

    expect(await change(admin, "bi-t-ana", { deletedAt: null })).toBe(1);
    expect(await titles(ana)).toEqual(["bi-t-ana", "bi-t-ana-sub"]);
  });
  it("hides the tickets of a deleted board from everyone but Administrators", async () => {
    await owner.query("UPDATE board SET deleted_at = now() WHERE id = $1", [id("bi-board")]);
    try {
      expect(await titles(tina)).toEqual([]);
      expect(await titles(ana)).toEqual([]);
      expect(await titles(admin)).toContain("bi-t-ana");
      await expect(create(tina)).rejects.toThrow();
    } finally {
      await owner.query("UPDATE board SET deleted_at = NULL WHERE id = $1", [id("bi-board")]);
    }
  });
  it("is closed to everyone in an archived company", async () => {
    expect(await change(tina, "bi-t-old", { title: "changed" })).toBe(0);
    expect(await change(admin, "bi-t-old", { title: "changed" })).toBe(0);
  });
  it.each([
    ["requester", { requesterId: bia.id }],
    ["number", { number: 500 }],
    ["company", { workspaceId: B }],
    ["board", { boardId: id("bi-second"), groupId: `${id("bi-second")}-intake`, statusId: `${id("bi-second")}-new` }],
  ])("never changes a ticket's %s", async (_, data) => {
    await expect(change(admin, "bi-t-ana", data)).rejects.toThrow();
  });
  it("cannot be erased", async () => {
    await expect(withActor(admin, (tx) => tx.ticket.deleteMany({ where: { id: id("bi-t-ana") } }))).rejects.toThrow();
  });
});

describe("consistency", () => {
  it("refuses a group or status of another board", async () => {
    await expect(change(tina, "bi-t-ana", { groupId: `${id("bi-second")}-intake` })).rejects.toThrow();
    await expect(change(tina, "bi-t-ana", { statusId: `${id("bi-second")}-new` })).rejects.toThrow();
  });
  it("allows one level of subitems", async () => {
    await expect(create(tina, { parentId: id("bi-t-ana-sub") })).rejects.toThrow();
  });
  it("moves subitems with their ticket", async () => {
    const later = `${id("bi-board")}-later`;
    expect(await change(tina, "bi-t-ana", { groupId: later })).toBe(1);
    const sub = await owner.query("SELECT group_id FROM ticket WHERE id = $1", [id("bi-t-ana-sub")]);
    expect(sub.rows[0].group_id).toBe(later);
  });
});

describe("subitems and column values", () => {
  const value = (who: Actor, ticketName: string, data: Record<string, unknown> = {}) =>
    withActor(who, (tx) =>
      tx.ticketValue.upsert({
        where: { ticketId_columnId: { ticketId: id(ticketName), columnId: `${id("bi-board")}-notes` } },
        create: {
          ticketId: id(ticketName),
          columnId: `${id("bi-board")}-notes`,
          workspaceId: A,
          boardId: id("bi-board"),
          ...data,
        },
        update: data,
      }),
    );

  it("lets a Technical add a subitem and write values", async () => {
    const parent = { parentId: id("bi-t-bia") };
    await expect(create(tina, parent)).resolves.toMatchObject(parent);
    await expect(value(tina, "bi-t-bia", { textValue: "done" })).resolves.toMatchObject({ textValue: "done" });
  });
  it("stops a User from writing values, even on their own ticket", async () => {
    await expect(value(ana, "bi-t-ana", { textValue: "mine" })).rejects.toThrow();
  });
  it("names only people of the company", async () => {
    await expect(value(tina, "bi-t-ana", { personId: bia.id })).resolves.toBeTruthy();
    await expect(value(tina, "bi-t-ana", { personId: boris.id })).rejects.toThrow();
  });
  it("keeps a value in its ticket's company", async () => {
    await expect(value(admin, "bi-t-ana", { workspaceId: B })).rejects.toThrow();
  });
});

describe("board setup", () => {
  const setUp = (who: Actor) =>
    withActor(who, (tx) => tx.board.create({ data: { workspaceId: A, name: randomUUID(), position: 9 } }));

  it("belongs to Administrators", async () => {
    await expect(setUp(admin)).resolves.toBeTruthy();
    for (const who of [tina, ana]) await expect(setUp(who)).rejects.toThrow();
    for (const who of [tina, ana]) {
      const renamed = await withActor(who, (tx) =>
        tx.boardStatus.updateMany({ where: { boardId: id("bi-board") }, data: { name: "x" } }),
      );
      expect(renamed.count).toBe(0);
    }
  });
  it("keeps board names unique in a company, ignoring case", async () => {
    const make = (workspaceId: string, name: string) =>
      withActor(admin, (tx) => tx.board.create({ data: { workspaceId, name, position: 0 } }));
    await make(A, id("Support"));
    await expect(make(A, id("SUPPORT"))).rejects.toThrow();
    await expect(make(B, id("Support"))).resolves.toBeTruthy();
  });
  it("keeps a folder and its boards in one company", async () => {
    const folder = await withActor(admin, (tx) =>
      tx.folder.create({ data: { workspaceId: B, name: "f", position: 0 } }),
    );
    await expect(
      withActor(admin, (tx) => tx.board.updateMany({ where: { id: id("bi-board") }, data: { folderId: folder.id } })),
    ).rejects.toThrow();
  });
});
