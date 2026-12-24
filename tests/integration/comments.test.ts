import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createBoard, deleteBoard } from "@/server/boards/service";
import { listTrash } from "@/server/boards/trash";
import type { Actor } from "@/server/db";
import {
  createComment,
  deleteComment,
  listComments,
  listMentionable,
  restoreComment,
  updateComment,
} from "@/server/tickets/comments";
import { createTicket, getTicket } from "@/server/tickets/service";
import { createSubitem } from "@/server/tickets/subitems";
import { deleteTicket, restoreTicket } from "@/server/tickets/trash";
import { assignTicket, updateTicket } from "@/server/tickets/work";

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

/** A ticket with one comment by this person. */
async function withComment(who: Actor, input: Record<string, unknown> = {}) {
  const made = await setUp();
  const commentId = (await ok(createComment(who, made.ticketId, { body: "first", ...input }))).id;
  const actions = async () => (await entries(commentId)).map((e) => e.action);
  return { ...made, commentId, actions };
}

async function failing(work: () => Promise<unknown>) {
  audit.fails = true;
  try {
    await expect(work()).rejects.toThrow("audit is down");
  } finally {
    audit.fails = false;
  }
}

describe("editing", () => {
  it.each([
    ["a User", ana],
    ["a Technical", tina],
    ["an Administrator", admin],
  ])("lets %s change their own text, keeping the previous one in the audit", async (_, who) => {
    const { ws, boardId, ticketId, commentId } = await withComment(who);
    await ok(updateComment(who, commentId, { body: " second " }));

    const [comment] = await listComments(who, ticketId);
    expect(comment).toMatchObject({ body: "second", editedAt: expect.any(Date) });
    expect((await entries(commentId)).at(-1)).toMatchObject({
      action: "comment.updated",
      actor_id: who.id,
      workspace_id: ws,
      before: { body: "first" },
      after: { body: "second" },
      metadata: { ticketId, boardId, number: 1 },
    });
  });

  it("records nothing when the text is the same", async () => {
    const { commentId, actions } = await withComment(tina);
    await ok(updateComment(tina, commentId, { body: "first " }));
    expect(await actions()).toEqual(["comment.created"]);
  });

  it("is only the author's, not even an Administrator's", async () => {
    const { ticketId, commentId } = await withComment(tina);
    for (const who of [admin, ana]) {
      await expect(updateComment(who, commentId, { body: "mine" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expect(updateComment(bia, commentId, { body: "mine" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await texts(tina, ticketId)).toEqual(["first"]);
  });

  it("does not show a User that an internal note exists", async () => {
    const { commentId } = await withComment(tina, { internal: true });
    await expect(updateComment(ana, commentId, { body: "mine" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("is refused to a User once the ticket is Closed, not to staff", async () => {
    const { ticketId, commentId, setStatus } = await withComment(ana);
    const reply = (await ok(createComment(tina, ticketId, { body: "reply" }))).id;
    await setStatus("CLOSED");

    expect(await updateComment(ana, commentId, { body: "late" })).toEqual({ ok: false, code: "CLOSED" });
    await ok(updateComment(tina, reply, { body: "reply, corrected" }));
  });

  it("refuses an empty text, and an archived company", async () => {
    const { ws, commentId } = await withComment(admin);
    expect(await updateComment(admin, commentId, { body: " " })).toEqual({ ok: false, code: "INVALID_COMMENT" });
    await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [ws]);
    expect(await updateComment(admin, commentId, { body: "x" })).toEqual({ ok: false, code: "ARCHIVED" });
    expect(await deleteComment(admin, commentId)).toEqual({ ok: false, code: "ARCHIVED" });
    expect(await restoreComment(admin, commentId)).toEqual({ ok: false, code: "ARCHIVED" });
  });

  it("changes nothing when the entry cannot be written", async () => {
    const { ticketId, commentId } = await withComment(tina);
    await failing(() => updateComment(tina, commentId, { body: "second" }));
    expect(await listComments(tina, ticketId)).toMatchObject([{ body: "first", editedAt: null }]);
  });
});

describe("deleting and restoring", () => {
  const trashed = async (ws: string) => (await listTrash(admin, ws)).comments.map((c) => c.id);

  it("hides the comment, lists it in the trash and brings it back", async () => {
    const { ws, ticketId, commentId, actions } = await withComment(tina);
    await ok(deleteComment(admin, commentId));

    for (const who of [ana, tina, admin]) expect(await texts(who, ticketId)).toEqual([]);
    expect((await listTrash(admin, ws)).comments).toMatchObject([
      { id: commentId, body: "first", internal: false, author: { name: tina.id }, ticket: { number: 1 } },
    ]);

    await ok(restoreComment(admin, commentId));
    expect(await texts(ana, ticketId)).toEqual(["first"]);
    expect(await trashed(ws)).toEqual([]);
    expect(await actions()).toEqual(["comment.created", "comment.deleted", "comment.restored"]);
  });

  it("is only for Administrators, even for the author", async () => {
    const { commentId, actions } = await withComment(tina);
    for (const who of [tina, ana]) {
      await expect(deleteComment(who, commentId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await ok(deleteComment(admin, commentId));
    for (const who of [tina, ana]) {
      await expect(restoreComment(who, commentId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    // Each refusal to delete names the comment; a refusal to restore comes before it is looked up.
    expect(await actions()).toEqual(["comment.created", "access.denied", "access.denied", "comment.deleted"]);
  });

  it("records once when done twice", async () => {
    const { commentId, actions } = await withComment(tina);
    await ok(deleteComment(admin, commentId));
    await expect(deleteComment(admin, commentId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await ok(restoreComment(admin, commentId));
    await ok(restoreComment(admin, commentId));
    // The second deletion asked for a comment that was no longer there.
    expect(await actions()).toEqual(["comment.created", "comment.deleted", "access.denied", "comment.restored"]);
  });

  it("waits for its ticket and board to be restored first", async () => {
    const { ws, boardId, ticketId, commentId } = await withComment(tina);
    await ok(deleteComment(admin, commentId));
    await ok(deleteTicket(admin, ticketId));
    // It would come back with its ticket, so only the ticket is listed.
    expect(await trashed(ws)).toEqual([]);
    expect(await restoreComment(admin, commentId)).toEqual({ ok: false, code: "PARENT_DELETED" });

    await ok(restoreTicket(admin, ticketId));
    await ok(deleteBoard(admin, boardId));
    expect(await trashed(ws)).toEqual([]);
    expect(await restoreComment(admin, commentId)).toEqual({ ok: false, code: "BOARD_DELETED" });
  });

  it("changes nothing when the entry cannot be written", async () => {
    const { ticketId, commentId } = await withComment(tina);
    await failing(() => deleteComment(admin, commentId));
    expect(await texts(tina, ticketId)).toEqual(["first"]);
    await ok(deleteComment(admin, commentId));
    await failing(() => restoreComment(admin, commentId));
    expect(await texts(tina, ticketId)).toEqual([]);
  });
});

describe("mentions", () => {
  const offered = async (who: Actor, ticketId: string) => (await listMentionable(who, ticketId)).map((p) => p.id);
  const mentioned = async (who: Actor, ticketId: string) =>
    (await listComments(who, ticketId)).map((c) => c.mentions.map((p) => p.id));
  // In these tests a person's name is their ID.
  const at = (who: Actor) => `@${who.id}`;

  it("offers staff everyone who can see the ticket, and marks who may read an internal note", async () => {
    const { ticketId } = await setUp();
    const people = await listMentionable(tina, ticketId);
    expect(people).toContainEqual({ id: ana.id, name: ana.id, staff: false });
    expect(people).toContainEqual({ id: admin.id, name: admin.id, staff: true });
    const ids = people.map((p) => p.id);
    for (const who of [tina, bia, outsider]) expect(ids).not.toContain(who.id);
  });

  it("offers a User only the people already there, and on a subitem those of its ticket", async () => {
    const { ticketId } = await setUp();
    expect(await offered(ana, ticketId)).toEqual([]);
    await ok(assignTicket(admin, ticketId, tina.id));
    await ok(createComment(admin, ticketId, { body: "secret", internal: true }));
    expect(await offered(ana, ticketId)).toEqual([tina.id]);

    const sub = (await ok(createSubitem(tina, ticketId, { title: "Toner" }))).id;
    expect(await offered(ana, sub)).toEqual([tina.id]);
    await ok(createComment(admin, sub, { body: "on it" }));
    expect((await offered(ana, sub)).sort()).toEqual([admin.id, tina.id].sort());
    expect(await offered(ana, ticketId)).toEqual([tina.id]);
  });

  it("offers nothing where nothing can be written", async () => {
    const { ticketId, setStatus } = await setUp();
    await setStatus("CLOSED");
    expect(await offered(ana, ticketId)).toEqual([]);
    await expect(offered(bia, ticketId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("keeps the people whose names are in the text, and records them", async () => {
    const { ticketId } = await setUp();
    const body = `${at(ana)} can you check?`;
    const made = await ok(createComment(tina, ticketId, { body, mentions: [ana.id, ana.id, admin.id] }));

    expect(await mentioned(ana, ticketId)).toEqual([[ana.id]]);
    expect(await entries(made.id)).toMatchObject([{ after: { body, internal: false, mentions: [ana.id] } }]);
  });

  it.each([
    ["a User naming someone not there", ana, admin, false],
    ["staff naming a User in an internal note", tina, ana, true],
    ["a person of another company", tina, outsider, false],
    ["another User of the company", admin, bia, false],
  ])("refuses %s", async (_, who, whom, internal) => {
    const { ticketId } = await setUp();
    const input = { body: at(whom), mentions: [whom.id], internal };
    expect(await createComment(who, ticketId, input)).toEqual({ ok: false, code: "INVALID_MENTION" });
    expect(await count(ticketId)).toBe(0);
  });

  it("follows the text when the author edits it", async () => {
    const { ticketId } = await setUp();
    const first = { body: at(ana), mentions: [ana.id] };
    const { id: commentId } = await ok(createComment(tina, ticketId, first));
    await ok(updateComment(tina, commentId, { body: at(admin), mentions: [admin.id] }));

    expect(await mentioned(tina, ticketId)).toEqual([[admin.id]]);
    expect((await entries(commentId)).at(-1)).toMatchObject({
      before: { body: first.body, mentions: [ana.id] },
      after: { body: at(admin), mentions: [admin.id] },
    });
    expect(await updateComment(tina, commentId, { body: at(bia), mentions: [bia.id] })).toEqual({
      ok: false,
      code: "INVALID_MENTION",
    });
  });

  it("lets a User keep a mention only their own comment holds", async () => {
    const { ticketId } = await setUp();
    const reply = await ok(createComment(tina, ticketId, { body: "hello" }));
    const mine = await ok(createComment(ana, ticketId, { body: at(tina), mentions: [tina.id] }));
    await ok(deleteComment(admin, reply.id));

    await ok(updateComment(ana, mine.id, { body: `${at(tina)} again`, mentions: [tina.id] }));
    expect(await mentioned(ana, ticketId)).toEqual([[tina.id]]);
  });

  it("writes no mention when the entry cannot be written", async () => {
    const { ticketId } = await setUp();
    await failing(() => createComment(tina, ticketId, { body: at(ana), mentions: [ana.id] }));
    expect(await count(ticketId)).toBe(0);
  });
});
