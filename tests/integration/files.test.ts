// Files, against real Postgres and a real S3-compatible server: who may send, attach and receive.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createBoard } from "@/server/boards/service";
import { type Actor, withActor } from "@/server/db";
import { attachFiles, checkUpload, downloadFile, listFiles, requestUpload } from "@/server/files/service";
import { createComment, deleteComment, listComments, updateComment } from "@/server/tickets/comments";
import { createTicket, listTickets } from "@/server/tickets/service";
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
const admin = actor("fl-admin");
const ana = actor("fl-ana");
const bia = actor("fl-bia");
const tina = actor("fl-tina");
const outsider = actor("fl-outsider");

const rows = async (sql: string, ...values: unknown[]) => (await owner.query(sql, values)).rows;
const entries = (entityId: string) =>
  rows("SELECT * FROM audit_event WHERE entity_id = $1 AND action <> 'access.denied'", entityId);

async function ok<T>(promise: Promise<{ ok: true; data: T } | { ok: false; code: string }>) {
  const result = await promise;
  if (!result.ok) throw new Error(result.code);
  return result.data;
}

const PDF = "%PDF-1.7 a small file";

async function setUp() {
  const ws = id(`fl-${randomUUID().slice(0, 6)}`);
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [ws]);
  for (const person of [ana, bia, tina]) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, person.id]);
  }
  const boardId = (await ok(createBoard(admin, ws, { name: "Support", folderId: null }))).id;
  const ticketId = (await ok(createTicket(ana, boardId, { title: "Printer" }))).id;
  const ask = (who: Actor, input: Record<string, unknown> = {}, to: Record<string, unknown> = { boardId, ticketId }) =>
    requestUpload(who, to, { name: "report.pdf", size: PDF.length, ...input });
  return { ws, boardId, ticketId, ask };
}

const send = (url: string, type: string, body: string) =>
  fetch(url, { method: "PUT", headers: { "Content-Type": type }, body }).then((r) => r.status);

/** Sent and checked, ready to be attached. */
async function uploaded(who: Actor, made: Awaited<ReturnType<typeof setUp>>, input: Record<string, unknown> = {}) {
  const upload = await ok(made.ask(who, input));
  expect(await send(upload.url, upload.type, PDF)).toBe(200);
  await ok(checkUpload(who, upload.id));
  return upload.id;
}

const attach = (who: Actor, ids: string[], to: { ticketId: string; commentId?: string }) =>
  withActor(who, (tx) => attachFiles(tx, who, ids, to));
const seen = (who: Actor, fileId: string) => withActor(who, (tx) => tx.file.count({ where: { id: fileId } }));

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

describe("asking to upload", () => {
  it.each([
    ["the User, on their ticket", ana],
    ["a Technical", tina],
    ["an Administrator", admin],
  ])("gives %s a link, and a record only they see", async (_, who) => {
    const made = await setUp();
    const upload = await ok(made.ask(who));
    expect(upload.type).toBe("application/pdf");
    expect(upload.url).toContain("X-Amz-Signature");
    expect(await seen(who, upload.id)).toBe(1);
    expect(await seen(bia, upload.id)).toBe(0);
    // Nothing is attached yet, so nothing is audited.
    expect(await entries(upload.id)).toEqual([]);
  });

  it("works for a ticket a User is about to create", async () => {
    const made = await setUp();
    await expect(ok(made.ask(bia, {}, { boardId: made.boardId }))).resolves.toBeTruthy();
  });

  it("is refused for another person's ticket and another company", async () => {
    const made = await setUp();
    await expect(made.ask(bia)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(made.ask(outsider)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(made.ask(outsider, {}, { boardId: made.boardId })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it.each([
    ["a program", { name: "setup.exe" }, "INVALID_FILE_TYPE"],
    ["a page", { name: "page.html" }, "INVALID_FILE_TYPE"],
    ["a file over 25 MB", { size: 25 * 1024 * 1024 + 1 }, "FILE_TOO_LARGE"],
    ["a path as a name", { name: "../x.pdf" }, "INVALID_FILE_NAME"],
    ["a name with a hidden direction mark", { name: "a\u202Efdp.pdf" }, "INVALID_FILE_NAME"],
    ["no bytes", { size: 0 }, "INVALID_FILE_NAME"],
  ])("refuses %s", async (_, input, code) => {
    const made = await setUp();
    expect(await made.ask(tina, input)).toEqual({ ok: false, code });
  });

  it("is refused to a User on a Closed ticket, and to everyone in an archived company", async () => {
    const made = await setUp();
    const [{ id: closed }] = await rows(
      "SELECT id FROM board_status WHERE board_id = $1 AND meaning = 'CLOSED'",
      made.boardId,
    );
    await ok(updateTicket(tina, made.ticketId, { statusId: closed }));
    expect(await made.ask(ana)).toEqual({ ok: false, code: "CLOSED" });
    await expect(ok(made.ask(tina))).resolves.toBeTruthy();

    await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [made.ws]);
    expect(await made.ask(admin)).toEqual({ ok: false, code: "ARCHIVED" });
  });
});

describe("what arrives", () => {
  it("must have the announced size and type, which storage enforces", async () => {
    const made = await setUp();
    const upload = await ok(made.ask(ana));
    expect(await send(upload.url, upload.type, `${PDF} and more`)).toBe(403);
    expect(await send(upload.url, "text/html", PDF)).toBe(403);
    expect(await checkUpload(ana, upload.id)).toEqual({ ok: false, code: "NOT_UPLOADED" });
  });

  it("must be what its name says", async () => {
    const made = await setUp();
    const upload = await ok(made.ask(ana));
    await send(upload.url, upload.type, "MZ".padEnd(PDF.length, "\0"));
    expect(await checkUpload(ana, upload.id)).toEqual({ ok: false, code: "INVALID_FILE" });
    // It is gone, so checking again finds nothing.
    expect(await checkUpload(ana, upload.id)).toEqual({ ok: false, code: "NOT_UPLOADED" });
    await expect(attach(ana, [upload.id], { ticketId: made.ticketId })).rejects.toThrow("not checked");
  });

  it("is checked only by whoever sent it", async () => {
    const made = await setUp();
    const upload = await ok(made.ask(ana));
    await send(upload.url, upload.type, PDF);
    await expect(checkUpload(tina, upload.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("cannot be replaced after it was checked", async () => {
    const made = await setUp();
    const upload = await ok(made.ask(ana));
    await send(upload.url, upload.type, PDF);
    await ok(checkUpload(ana, upload.id));
    // The link still works for a few minutes, but what it writes is never read.
    await send(upload.url, upload.type, "MZ".padEnd(PDF.length, "\0"));
    await ok(checkUpload(ana, upload.id));
    await attach(ana, [upload.id], { ticketId: made.ticketId });

    const { url } = await downloadFile(ana, upload.id);
    expect(await (await fetch(url)).text()).toBe(PDF);
  });
});

describe("attaching and downloading", () => {
  it("records the attached file, and hands out a link that downloads it under its name", async () => {
    const made = await setUp();
    const fileId = await uploaded(ana, made, { name: "relatório 1.pdf" });
    await attach(ana, [fileId], { ticketId: made.ticketId });

    expect(await entries(fileId)).toMatchObject([
      {
        action: "file.uploaded",
        actor_id: ana.id,
        workspace_id: made.ws,
        after: { name: "relatório 1.pdf", size: PDF.length },
        metadata: { ticketId: made.ticketId, boardId: made.boardId, number: 1 },
      },
    ]);
    for (const who of [ana, tina, admin]) {
      const got = await fetch((await downloadFile(who, fileId)).url);
      expect(got.headers.get("content-disposition")).toBe("attachment; filename*=UTF-8''relat%C3%B3rio%201.pdf");
      expect(await got.text()).toBe(PDF);
    }
    expect(
      await rows("SELECT actor_id FROM activity_event WHERE entity_id = $1 AND action = 'file.downloaded'", fileId),
    ).toHaveLength(3);
    for (const who of [bia, outsider]) {
      await expect(downloadFile(who, fileId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
  });

  it("gives no link for a file that is not attached", async () => {
    const made = await setUp();
    const fileId = await uploaded(ana, made);
    await expect(downloadFile(ana, fileId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("is only the uploader's, on their own comment", async () => {
    const made = await setUp();
    const fileId = await uploaded(tina, made);
    const theirs = (await ok(createComment(admin, made.ticketId, { body: "x" }))).id;
    await expect(attach(admin, [fileId], { ticketId: made.ticketId })).rejects.toThrow();
    await expect(attach(tina, [fileId], { ticketId: made.ticketId, commentId: theirs })).rejects.toThrow();
  });

  it("stays on the board it was sent for", async () => {
    const [one, two] = [await setUp(), await setUp()];
    const fileId = await uploaded(tina, one);
    await expect(attach(tina, [fileId], { ticketId: two.ticketId })).rejects.toThrow();
  });

  it("hides the files of an internal note and of a deleted comment", async () => {
    const made = await setUp();
    const note = (await ok(createComment(tina, made.ticketId, { body: "note", internal: true }))).id;
    const reply = (await ok(createComment(tina, made.ticketId, { body: "reply" }))).id;
    const [secret, open] = [await uploaded(tina, made), await uploaded(tina, made)];
    await attach(tina, [secret], { ticketId: made.ticketId, commentId: note });
    await attach(tina, [open], { ticketId: made.ticketId, commentId: reply });

    expect(await seen(ana, secret)).toBe(0);
    await expect(downloadFile(ana, secret)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(downloadFile(ana, open)).resolves.toBeTruthy();

    await ok(deleteComment(admin, reply));
    for (const who of [ana, tina]) await expect(downloadFile(who, open)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("changes nothing when the entry cannot be written", async () => {
    const made = await setUp();
    const fileId = await uploaded(ana, made);
    audit.fails = true;
    try {
      await expect(attach(ana, [fileId], { ticketId: made.ticketId })).rejects.toThrow("audit is down");
    } finally {
      audit.fails = false;
    }
    await expect(downloadFile(ana, fileId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("what the spec promises about files", () => {
  it("shows another User nothing of an attached file, even asking the database", async () => {
    const made = await setUp();
    const fileId = await uploaded(ana, made);
    await attach(ana, [fileId], { ticketId: made.ticketId });
    expect(await seen(ana, fileId)).toBe(1);
    for (const who of [bia, outsider]) expect(await seen(who, fileId)).toBe(0);
  });

  it("lists a subitem's files on the subitem, not on its ticket", async () => {
    const made = await setUp();
    const sub = (await ok(createSubitem(tina, made.ticketId, { title: "Toner" }))).id;
    const upload = await ok(made.ask(ana, {}, { boardId: made.boardId, ticketId: sub }));
    await send(upload.url, upload.type, PDF);
    await ok(createComment(ana, sub, { files: [upload.id] }));

    expect(await listFiles(ana, sub)).toMatchObject([{ id: upload.id }]);
    expect(await listFiles(ana, made.ticketId)).toEqual([]);
    await expect(listFiles(bia, sub)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(downloadFile(bia, upload.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("still downloads in an archived company, which only Administrators see", async () => {
    const made = await setUp();
    const fileId = await uploaded(ana, made);
    await attach(ana, [fileId], { ticketId: made.ticketId });
    await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [made.ws]);
    await expect(downloadFile(admin, fileId)).resolves.toBeTruthy();
    for (const who of [ana, tina]) await expect(downloadFile(who, fileId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("never writes a signed link into the audit or activity logs", async () => {
    const made = await setUp();
    const fileId = await uploaded(ana, made);
    await attach(ana, [fileId], { ticketId: made.ticketId });
    await downloadFile(ana, fileId);
    for (const table of ["audit_event", "activity_event"]) {
      const written = await rows(`SELECT e::text AS row FROM ${table} e WHERE workspace_id = $1`, made.ws);
      expect(written.length).toBeGreaterThan(0);
      expect(written.filter(({ row }) => /X-Amz|https?:\/\//.test(row))).toEqual([]);
    }
  });

  it("allows at most 10 files on a new ticket", async () => {
    const made = await setUp();
    const files = Array.from({ length: 11 }, () => randomUUID());
    expect(await createTicket(bia, made.boardId, { title: "Screen", files })).toEqual({
      ok: false,
      code: "INVALID_INPUT",
    });
  });
});

describe("the records, whatever a service does", () => {
  it("never change what a file is, move an attached one or let anyone erase it", async () => {
    const made = await setUp();
    const fileId = await uploaded(tina, made);
    await attach(tina, [fileId], { ticketId: made.ticketId });
    const change = (who: Actor, data: Record<string, unknown>) =>
      withActor(who, (tx) => tx.file.updateMany({ where: { id: fileId }, data }));

    for (const data of [{ name: "other.pdf" }, { size: 1 }, { storageKey: "x" }, { readyAt: null }]) {
      await expect(change(admin, data)).rejects.toThrow();
    }
    await expect(change(tina, { deletedAt: new Date() })).rejects.toThrow();
    await expect(withActor(admin, (tx) => tx.file.deleteMany({ where: { id: fileId } }))).rejects.toThrow();
  });
});

describe("files in a comment", () => {
  const listed = async (who: Actor, ticketId: string) => (await listFiles(who, ticketId)).map((f) => f.name).sort();
  const commentCount = async (ticketId: string) =>
    (await rows("SELECT count(*)::int AS n FROM comment WHERE ticket_id = $1", ticketId))[0].n;

  it("are attached with it, with or without text, and listed with the ticket", async () => {
    const made = await setUp();
    const fileId = await uploaded(ana, made);
    const comment = await ok(createComment(ana, made.ticketId, { files: [fileId] }));

    expect(await listComments(tina, made.ticketId)).toMatchObject([
      { id: comment.id, body: "", files: [{ id: fileId, name: "report.pdf", size: PDF.length }] },
    ]);
    expect(await listed(tina, made.ticketId)).toEqual(["report.pdf"]);
    expect((await entries(fileId))[0].metadata).toMatchObject({ commentId: comment.id });
  });

  it("need not have been checked beforehand: sending the comment checks them", async () => {
    const made = await setUp();
    const upload = await ok(made.ask(ana));
    await send(upload.url, upload.type, PDF);
    await expect(ok(createComment(ana, made.ticketId, { body: "see", files: [upload.id] }))).resolves.toBeTruthy();
  });

  it("stop the comment when one is not what it claims or never arrived", async () => {
    const made = await setUp();
    const good = await uploaded(ana, made);
    const bad = await ok(made.ask(ana));
    await send(bad.url, bad.type, "MZ".padEnd(PDF.length, "\0"));
    const absent = await ok(made.ask(ana));

    const create = (id: string) => createComment(ana, made.ticketId, { body: "x", files: [good, id] });
    expect(await create(bad.id)).toEqual({ ok: false, code: "INVALID_FILE" });
    expect(await create(absent.id)).toEqual({ ok: false, code: "NOT_UPLOADED" });
    expect(await commentCount(made.ticketId)).toBe(0);
    expect(await listed(ana, made.ticketId)).toEqual([]);
  });

  it("cannot be someone else's upload", async () => {
    const made = await setUp();
    const fileId = await uploaded(tina, made);
    await expect(createComment(ana, made.ticketId, { body: "x", files: [fileId] })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await commentCount(made.ticketId)).toBe(0);
  });

  it("need text or a file, and are at most ten", async () => {
    const made = await setUp();
    const eleven = Array.from({ length: 11 }, () => randomUUID());
    for (const input of [{}, { body: " ", files: [] }, { body: "x", files: eleven }]) {
      expect(await createComment(tina, made.ticketId, input)).toEqual({ ok: false, code: "INVALID_COMMENT" });
    }
  });

  it("let the text be emptied, but not when there is no file", async () => {
    const made = await setUp();
    const fileId = await uploaded(tina, made);
    const withFile = await ok(createComment(tina, made.ticketId, { body: "x", files: [fileId] }));
    const bare = await ok(createComment(tina, made.ticketId, { body: "y" }));

    await ok(updateComment(tina, withFile.id, { body: "" }));
    expect(await updateComment(tina, bare.id, { body: "" })).toEqual({ ok: false, code: "INVALID_COMMENT" });
  });

  it("of an internal note or a deleted comment are not listed", async () => {
    const made = await setUp();
    const secret = await uploaded(tina, made, { name: "secret.pdf" });
    const open = await uploaded(tina, made, { name: "open.pdf" });
    await ok(createComment(tina, made.ticketId, { files: [secret], internal: true }));
    const reply = await ok(createComment(tina, made.ticketId, { files: [open] }));

    expect(await listed(tina, made.ticketId)).toEqual(["open.pdf", "secret.pdf"]);
    expect(await listed(ana, made.ticketId)).toEqual(["open.pdf"]);
    await ok(deleteComment(admin, reply.id));
    // An Administrator can read them, but they are not on the ticket any more.
    expect(await listed(admin, made.ticketId)).toEqual(["secret.pdf"]);
    await expect(listFiles(bia, made.ticketId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("are not attached when the entry cannot be written", async () => {
    const made = await setUp();
    const fileId = await uploaded(ana, made);
    audit.fails = true;
    try {
      await expect(createComment(ana, made.ticketId, { files: [fileId] })).rejects.toThrow("audit is down");
    } finally {
      audit.fails = false;
    }
    expect(await commentCount(made.ticketId)).toBe(0);
    expect(await listed(ana, made.ticketId)).toEqual([]);
  });
});

describe("files of a new ticket", () => {
  const forNew = async (who: Actor, made: Awaited<ReturnType<typeof setUp>>, body = PDF) => {
    const upload = await ok(made.ask(who, {}, { boardId: made.boardId }));
    await send(upload.url, upload.type, body);
    return upload.id;
  };
  const tickets = async (made: Awaited<ReturnType<typeof setUp>>) =>
    (await listTickets(admin, made.ws, made.boardId)).groups.flatMap((g) => g.tickets).length;

  it("are attached to it when it is created", async () => {
    const made = await setUp();
    const fileId = await forNew(bia, made);
    const ticket = await ok(createTicket(bia, made.boardId, { title: "Screen", files: [fileId] }));

    expect(await listFiles(bia, ticket.id)).toMatchObject([{ id: fileId, commentId: null }]);
    expect(await listFiles(tina, ticket.id)).toHaveLength(1);
  });

  it("stop the ticket when one is not what it claims", async () => {
    const made = await setUp();
    const fileId = await forNew(bia, made, "MZ".padEnd(PDF.length, "\0"));
    expect(await createTicket(bia, made.boardId, { title: "Screen", files: [fileId] })).toEqual({
      ok: false,
      code: "INVALID_FILE",
    });
    expect(await tickets(made)).toBe(1);
  });
});
