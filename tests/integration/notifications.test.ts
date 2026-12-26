// Who is told about what. The database creates the notifications, whatever made the change.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBoard } from "@/server/boards/service";
import { type Actor, authDb, withActor } from "@/server/db";
import { countUnread, listPage, listRecent, markAllRead, markTicketRead } from "@/server/notifications/service";
import { createComment, updateComment } from "@/server/tickets/comments";
import { createTicket } from "@/server/tickets/service";
import { createSubitem } from "@/server/tickets/subitems";
import { assignTicket, takeTicket, updateTicket } from "@/server/tickets/work";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const id = (name: string) => `${name}-${run}`;
const actor = (name: string): Actor => ({ id: id(name), meta: {} });
const admin = actor("ntf-admin");
const tina = actor("ntf-tina");
const theo = actor("ntf-theo");
const ana = actor("ntf-ana");
const bia = actor("ntf-bia");

const rows = async (sql: string, ...values: unknown[]) => (await owner.query(sql, values)).rows;

async function ok<T>(promise: Promise<{ ok: true; data: T } | { ok: false; code: string }>) {
  const result = await promise;
  if (!result.ok) throw new Error(result.code);
  return result.data;
}

let ws: string;
let boardId: string;
let status: (meaning: string) => string;

/** What each person was told about a ticket since the last look, as "name KIND". */
async function told(ticket: string) {
  const found = await rows(`DELETE FROM notification WHERE ticket_id = $1 RETURNING user_id, kind`, ticket);
  // Other test files make Administrators too, who hear of every new ticket. Only ours are counted.
  return found
    .filter((n) => (n.user_id as string).endsWith(`-${run}`))
    .map((n) => `${(n.user_id as string).slice(4, -(run.length + 1))} ${n.kind}`)
    .sort();
}

const open = async (who: Actor) => (await ok(createTicket(who, boardId, { title: "Printer" }))).id;
const comment = async (
  who: Actor,
  ticket: string,
  { internal = false, body = "Hello", mentions = [] as string[] } = {},
) => (await ok(createComment(who, ticket, { body, internal, mentions, files: [] }))).id;

beforeAll(async () => {
  await owner.connect();
  for (const [person, role] of [
    [admin, "ADMIN"],
    [tina, "TECHNICAL"],
    [theo, "TECHNICAL"],
    [ana, "USER"],
    [bia, "USER"],
  ] as const) {
    await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $1 || '@example.com', $2::"Role")`, [
      person.id,
      role,
    ]);
  }
  ws = id("ntf-company");
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [ws]);
  for (const person of [tina, theo, ana, bia]) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, person.id]);
  }
  boardId = (await ok(createBoard(admin, ws, { name: "Support", folderId: null }))).id;
  const statuses = await rows("SELECT id, meaning FROM board_status WHERE board_id = $1", boardId);
  status = (meaning) => statuses.find((s) => s.meaning === meaning)!.id as string;
});
afterAll(async () => {
  await owner.end();
  await authDb.$disconnect();
});

describe("who is notified", () => {
  it("tells the company's Technicals and the Administrators of a new ticket, not its author", async () => {
    expect(await told(await open(ana))).toEqual(["admin NEW_TICKET", "theo NEW_TICKET", "tina NEW_TICKET"]);
    expect(await told(await open(tina))).toEqual(["admin NEW_TICKET", "theo NEW_TICKET"]);
  });

  it("tells the new assignee, and nobody when a ticket is taken", async () => {
    const ticket = await open(ana);
    await told(ticket);

    await ok(takeTicket(tina, ticket));
    expect(await told(ticket)).toEqual([]);
    await ok(assignTicket(admin, ticket, theo.id));
    expect(await told(ticket)).toEqual(["theo ASSIGNED"]);
    await ok(assignTicket(admin, ticket, null));
    expect(await told(ticket)).toEqual([]);
  });

  it("tells the requester and the assignee of a comment, and of a status", async () => {
    const ticket = await open(ana);
    await ok(assignTicket(admin, ticket, theo.id));
    await told(ticket);

    await comment(tina, ticket);
    expect(await told(ticket)).toEqual(["ana COMMENT", "theo COMMENT"]);
    await comment(ana, ticket);
    expect(await told(ticket)).toEqual(["theo COMMENT"]);

    await ok(updateTicket(theo, ticket, { statusId: status("WAITING") }));
    expect(await rows("SELECT status_id FROM notification WHERE ticket_id = $1", ticket)).toEqual([
      { status_id: status("WAITING") },
    ]);
    expect(await told(ticket)).toEqual(["ana STATUS"]);
  });

  it("gives one notification for one action, the most specific", async () => {
    const ticket = await open(ana);
    await ok(assignTicket(admin, ticket, theo.id));
    await ok(updateTicket(theo, ticket, { statusId: status("WAITING") }));
    await told(ticket);

    // A User's answer also brings the ticket back to work.
    await comment(ana, ticket);
    expect(await told(ticket)).toEqual(["theo COMMENT"]);

    await comment(tina, ticket, { body: `Ask @${theo.id}`, mentions: [theo.id] });
    expect(await told(ticket)).toEqual(["ana COMMENT", "theo MENTION"]);
  });

  it("tells only the people an edit newly mentions", async () => {
    const ticket = await open(ana);
    const said = await comment(tina, ticket, { body: `@${theo.id}`, mentions: [theo.id] });
    await told(ticket);

    await ok(updateComment(tina, said, { body: `@${theo.id} and @${admin.id}`, mentions: [theo.id, admin.id] }));

    expect(await told(ticket)).toEqual(["admin MENTION"]);
  });

  it("never tells a User of an internal note", async () => {
    const ticket = await open(ana);
    await ok(assignTicket(admin, ticket, theo.id));
    await told(ticket);

    await comment(tina, ticket, { internal: true });

    expect(await told(ticket)).toEqual(["theo COMMENT"]);
  });

  it("counts no subitem as a new ticket, and tells the ticket's requester of what happens in it", async () => {
    const ticket = await open(ana);
    const sub = (await ok(createSubitem(tina, ticket, { title: "Cable" }))).id;
    expect(await told(sub)).toEqual([]);

    await comment(theo, sub);

    expect(await told(sub)).toEqual(["ana COMMENT", "tina COMMENT"]);
  });

  it("lets each person read their own alone, and write nothing but that they read it", async () => {
    const ticket = await open(ana);
    await comment(tina, ticket);
    const mine = (who: Actor) =>
      withActor(who, (tx) => tx.notification.findMany({ where: { ticketId: ticket }, select: { userId: true } }));

    expect(await mine(ana)).toEqual([{ userId: ana.id }]);
    expect(await mine(admin)).toEqual([{ userId: admin.id }]);
    expect(await mine(bia)).toEqual([]);
    for (const who of [ana, admin]) {
      await expect(
        withActor(who, (tx) =>
          tx.notification.createMany({
            data: [{ userId: bia.id, ticketId: ticket, workspaceId: ws, kind: "COMMENT", txid: BigInt(1) }],
          }),
        ),
      ).rejects.toThrow();
      await expect(
        withActor(who, (tx) => tx.notification.updateMany({ where: { ticketId: ticket }, data: { kind: "MENTION" } })),
      ).rejects.toThrow();
    }
    const others = await withActor(bia, (tx) =>
      tx.notification.updateMany({ where: { ticketId: ticket }, data: { readAt: new Date() } }),
    );
    expect(others.count).toBe(0);

    // Gone with the access, and back with it.
    await owner.query("DELETE FROM workspace_member WHERE workspace_id = $1 AND user_id = $2", [ws, ana.id]);
    expect(await mine(ana)).toEqual([]);
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, ana.id]);
    expect(await mine(ana)).toHaveLength(1);
  });
});

describe("reading them", () => {
  it("says who did what, names included that the reader could not look up", async () => {
    const ticket = await open(ana);
    await ok(updateTicket(admin, ticket, { statusId: status("WAITING") }));

    const [latest] = await listRecent(ana, 20);

    expect(latest).toMatchObject({ kind: "STATUS", actor: admin.id, title: "Printer", company: ws, read: false });
    expect(latest.status).toBeTruthy();
    expect(latest.href).toContain(`/b/${boardId}/t/${ticket}`);
  });

  it("marks those of a ticket, or all, and only one's own", async () => {
    await markAllRead(theo);
    await markAllRead(tina);
    const first = await open(ana);
    const second = await open(ana);
    expect(await countUnread(theo)).toBe(2);

    expect(await markTicketRead(theo, first)).toEqual({ ok: true, data: { count: 1 } });
    expect(await markTicketRead(bia, second)).toEqual({ ok: true, data: { count: 0 } });
    expect(await markTicketRead(theo, 7)).toEqual({ ok: false, code: "INVALID_INPUT" });
    expect(await countUnread(theo)).toBe(1);
    expect(await countUnread(tina)).toBe(2);

    await markAllRead(theo);
    expect(await countUnread(theo)).toBe(0);
    expect(await countUnread(tina)).toBe(2);
    expect((await listPage(theo, "nonsense")).page).toBe(1);
  });

  it("hides those of a deleted ticket, from those who may see the trash too", async () => {
    const ticket = await open(ana);
    const held = async () => (await listRecent(admin, 20)).some((n) => n.href.endsWith(ticket));
    expect(await held()).toBe(true);

    await owner.query("UPDATE ticket SET deleted_at = now() WHERE id = $1", [ticket]);
    expect(await held()).toBe(false);
  });
});
