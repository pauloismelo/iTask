import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createBoard } from "@/server/boards/service";
import type { Actor } from "@/server/db";
import { createComment, listComments } from "@/server/tickets/comments";
import { createTicket, getTicket } from "@/server/tickets/service";
import { createSubitem } from "@/server/tickets/subitems";
import { updateTicket } from "@/server/tickets/work";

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
const admin = actor("cm-admin");
const ana = actor("cm-ana");
const bia = actor("cm-bia");
const tina = actor("cm-tina");
const outsider = actor("cm-outsider");

const rows = async (sql: string, ...values: unknown[]) => (await owner.query(sql, values)).rows;
const entries = (entityId: string) =>
  rows("SELECT * FROM audit_event WHERE entity_id = $1 AND action <> 'ticket.created' ORDER BY occurred_at, id", entityId);

async function ok<T>(promise: Promise<{ ok: true; data: T } | { ok: false; code: string }>) {
  const result = await promise;
  if (!result.ok) throw new Error(result.code);
  return result.data;
}

/** A company with two Users and a Technical, a board, and a ticket of Ana's. */
async function setUp() {
  const ws = id(`cm-${randomUUID().slice(0, 6)}`);
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [ws]);
  for (const person of [ana, bia, tina]) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, person.id]);
  }
  const boardId = (await ok(createBoard(admin, ws, { name: "Support", folderId: null }))).id;
  const ticketId = (await ok(createTicket(ana, boardId, { title: "Printer" }))).id;
  const status = async (meaning: string) =>
    (await rows("SELECT id FROM board_status WHERE board_id = $1 AND meaning = $2", boardId, meaning))[0].id as string;
  const setStatus = async (meaning: string, of = ticketId) =>
    ok(updateTicket(tina, of, { statusId: await status(meaning) }));
  return { ws, boardId, ticketId, status, setStatus };
}

const texts = async (who: Actor, ticketId: string) => (await listComments(who, ticketId)).map((c) => c.body);
const count = async (ticketId: string) =>
  (await rows("SELECT count(*)::int AS n FROM comment WHERE ticket_id = $1", ticketId))[0].n;

beforeAll(async () => {
  await owner.connect();
  for (const [person, role] of [
    [admin, "ADMIN"],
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

describe("commenting", () => {
  it.each([
    ["the User who opened it", ana],
    ["a Technical", tina],
    ["an Administrator", admin],
  ])("works for %s, and records it", async (_, who) => {
    const { ws, boardId, ticketId } = await setUp();
    const made = await ok(createComment(who, ticketId, { body: "  On it\nnow  " }));

    expect(await listComments(who, ticketId)).toMatchObject([
      { id: made.id, body: "On it\nnow", internal: false, author: { id: who.id, name: who.id } },
    ]);
    expect(await entries(made.id)).toMatchObject([
      {
        action: "comment.created",
        entity_type: "comment",
        actor_id: who.id,
        workspace_id: ws,
        after: { body: "On it\nnow", internal: false },
        metadata: { ticketId, boardId, number: 1 },
      },
    ]);
  });

  it("is refused to another User and to another company as if the ticket did not exist", async () => {
    const { ticketId } = await setUp();
    for (const who of [bia, outsider]) {
      await expect(createComment(who, ticketId, { body: "hi" })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(listComments(who, ticketId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    expect(await count(ticketId)).toBe(0);
  });

  it("keeps internal notes to staff", async () => {
    const { ticketId } = await setUp();
    await ok(createComment(tina, ticketId, { body: "reply" }));
    await ok(createComment(admin, ticketId, { body: "secret", internal: true }));

    expect(await texts(tina, ticketId)).toEqual(["reply", "secret"]);
    expect(await texts(ana, ticketId)).toEqual(["reply"]);
    await expect(createComment(ana, ticketId, { body: "x", internal: true })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(await count(ticketId)).toBe(2);
  });

  it.each([
    ["no text", { body: " \n " }],
    ["a text too long", { body: "x".repeat(10_001) }],
    ["an unknown field", { body: "x", authorId: "someone" }],
  ])("refuses %s", async (_, input) => {
    const { ticketId } = await setUp();
    expect(await createComment(tina, ticketId, input)).toEqual({ ok: false, code: "INVALID_COMMENT" });
    expect(await count(ticketId)).toBe(0);
  });

  it("is refused in an archived company, though it can still be read", async () => {
    const { ws, ticketId } = await setUp();
    await ok(createComment(tina, ticketId, { body: "before" }));
    await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [ws]);

    expect(await createComment(admin, ticketId, { body: "after" })).toEqual({ ok: false, code: "ARCHIVED" });
    expect(await texts(admin, ticketId)).toEqual(["before"]);
  });

  it("changes nothing when the entry cannot be written", async () => {
    const { ticketId, setStatus, status } = await setUp();
    await setStatus("WAITING");
    audit.fails = true;
    try {
      await expect(createComment(ana, ticketId, { body: "hi" })).rejects.toThrow("audit is down");
    } finally {
      audit.fails = false;
    }
    expect(await count(ticketId)).toBe(0);
    expect((await getTicket(ana, ticketId)).statusId).toBe(await status("WAITING"));
  });
});

describe("the status", () => {
  it.each(["WAITING", "RESOLVED"])("leaves %s when the User comments, and the change is recorded", async (from) => {
    const { boardId, ticketId, status, setStatus } = await setUp();
    await setStatus(from);
    const made = await ok(createComment(ana, ticketId, { body: "Still broken" }));

    const [before, after] = [await status(from), await status("IN_PROGRESS")];
    expect((await getTicket(ana, ticketId)).statusId).toBe(after);
    expect((await entries(ticketId)).at(-1)).toMatchObject({
      action: "ticket.updated",
      actor_id: ana.id,
      before: { statusId: before },
      after: { statusId: after },
      metadata: { boardId, number: 1, commentId: made.id },
    });
  });

  it("stays when staff comment", async () => {
    const { ticketId, status, setStatus } = await setUp();
    await setStatus("WAITING");
    const recorded = (await entries(ticketId)).length;
    await ok(createComment(tina, ticketId, { body: "Any news?" }));

    expect((await getTicket(tina, ticketId)).statusId).toBe(await status("WAITING"));
    expect(await entries(ticketId)).toHaveLength(recorded);
  });

  it("Closed refuses the User and not staff", async () => {
    const { ticketId, setStatus } = await setUp();
    await setStatus("CLOSED");

    expect(await createComment(ana, ticketId, { body: "hi" })).toEqual({ ok: false, code: "CLOSED" });
    await ok(createComment(tina, ticketId, { body: "note" }));
    expect(await count(ticketId)).toBe(1);
  });

  it("closed at the same moment as the User's comment still refuses it", async () => {
    const { ticketId, status } = await setUp();
    const closed = await status("CLOSED");
    await owner.query("BEGIN");
    await owner.query("UPDATE ticket SET status_id = $2 WHERE id = $1", [ticketId, closed]);
    // Reads the ticket as it was, then waits for this transaction at the insert.
    const result = createComment(ana, ticketId, { body: "hi" });
    await new Promise((resolve) => setTimeout(resolve, 300));
    await owner.query("COMMIT");

    expect(await result).toEqual({ ok: false, code: "CLOSED" });
    expect(await count(ticketId)).toBe(0);
  });

  it("is that of the subitem commented on, which also follows its ticket's closing", async () => {
    const { ticketId, status, setStatus } = await setUp();
    const sub = (await ok(createSubitem(tina, ticketId, { title: "Toner" }))).id;
    await setStatus("WAITING", sub);
    await setStatus("WAITING");

    await ok(createComment(ana, sub, { body: "Bought" }));
    expect((await getTicket(ana, ticketId)).statusId).toBe(await status("WAITING"));
    expect((await getTicket(ana, sub)).statusId).toBe(await status("IN_PROGRESS"));

    await setStatus("CLOSED");
    expect(await createComment(ana, sub, { body: "again" })).toEqual({ ok: false, code: "CLOSED" });
  });
});
