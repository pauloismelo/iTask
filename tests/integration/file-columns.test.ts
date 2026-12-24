// The File column: who adds and removes its files, against real Postgres and storage.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createColumn, deleteColumn } from "@/server/boards/columns";
import { createBoard } from "@/server/boards/service";
import { type Actor, withActor } from "@/server/db";
import { addColumnFiles, removeColumnFile } from "@/server/files/column";
import { checkUpload, downloadFile, listFiles, requestUpload } from "@/server/files/service";
import { createTicket, getTicket, listTickets } from "@/server/tickets/service";
import { createSubitem } from "@/server/tickets/subitems";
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
const admin = actor("fc-admin");
const ana = actor("fc-ana");
const bia = actor("fc-bia");
const tina = actor("fc-tina");
const outsider = actor("fc-outsider");

const rows = async (sql: string, ...values: unknown[]) => (await owner.query(sql, values)).rows;
const entries = (entityId: string, action: string) =>
  rows("SELECT * FROM audit_event WHERE entity_id = $1 AND action = $2", entityId, action);

async function ok<T>(promise: Promise<{ ok: true; data: T } | { ok: false; code: string }>) {
  const result = await promise;
  if (!result.ok) throw new Error(result.code);
  return result.data;
}

const PDF = "%PDF-1.7 a small file";

async function setUp() {
  const ws = id(`fc-${randomUUID().slice(0, 6)}`);
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [ws]);
  for (const person of [ana, bia, tina]) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, person.id]);
  }
  const boardId = (await ok(createBoard(admin, ws, { name: "Support", folderId: null }))).id;
  const columnId = (await ok(createColumn(admin, boardId, { name: "Evidence", type: "FILE" }))).id;
  const textId = (await ok(createColumn(admin, boardId, { name: "Note", type: "TEXT" }))).id;
  const ticketId = (await ok(createTicket(ana, boardId, { title: "Printer" }))).id;
  return { ws, boardId, columnId, textId, ticketId };
}
type Made = Awaited<ReturnType<typeof setUp>>;

/** Sent and checked, ready to be attached. */
async function uploaded(who: Actor, made: Made, name = "report.pdf") {
  const to = { boardId: made.boardId, ticketId: made.ticketId };
  const upload = await ok(requestUpload(who, to, { name, size: PDF.length }));
  const headers = { "Content-Type": upload.type };
  expect((await fetch(upload.url, { method: "PUT", headers, body: PDF })).status).toBe(200);
  await ok(checkUpload(who, upload.id));
  return upload.id;
}

const add = (who: Actor, made: Made, files: string[], columnId = made.columnId, ticketId = made.ticketId) =>
  addColumnFiles(who, ticketId, columnId, { files });
const value = async (who: Actor, made: Made) => (await getTicket(who, made.ticketId)).values[made.columnId];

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

describe("adding files to a File column", () => {
  it.each([
    ["a Technical", tina],
    ["an Administrator", admin],
  ])("is allowed to %s, and recorded", async (_, who) => {
    const made = await setUp();
    const file = await uploaded(who, made);
    await ok(add(who, made, [file]));

    const stored = [{ id: file, name: "report.pdf", size: PDF.length }];
    expect(await value(ana, made)).toEqual(stored);
    const table = await listTickets(who, made.ws, made.boardId);
    const [row] = table.groups.flatMap((group) => group.tickets);
    expect(row.values[made.columnId]).toEqual(stored);
    expect(await listFiles(ana, made.ticketId)).toMatchObject(stored);
    expect((await downloadFile(ana, file)).url).toContain("X-Amz-Signature");
    expect(await entries(file, "file.uploaded")).toMatchObject([
      {
        actor_id: who.id,
        after: { name: "report.pdf", size: PDF.length },
        metadata: { ticketId: made.ticketId, columnId: made.columnId, boardId: made.boardId, number: 1 },
      },
    ]);
  });

  it("is refused to a User, on their own ticket too", async () => {
    const made = await setUp();
    const file = await uploaded(ana, made);
    await expect(add(ana, made, [file])).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await value(ana, made)).toBeUndefined();
  });

  it("is refused to a Technical of another company", async () => {
    const made = await setUp();
    await expect(add(outsider, made, [randomUUID()])).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("is refused for another type of column, a subitem and an archived company", async () => {
    const made = await setUp();
    const file = await uploaded(tina, made);
    expect(await add(tina, made, [file], made.textId)).toEqual({ ok: false, code: "INVALID_COLUMN" });
    const subitem = (await ok(createSubitem(tina, made.ticketId, { title: "Toner" }))).id;
    expect(await add(tina, made, [file], made.columnId, subitem)).toEqual({ ok: false, code: "INVALID_INPUT" });
    const another = await uploaded(admin, made);
    await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [made.ws]);
    expect(await add(admin, made, [another])).toEqual({ ok: false, code: "ARCHIVED" });
  });

  it("cannot be done by setting the value", async () => {
    const made = await setUp();
    expect(await setValue(tina, made.ticketId, made.columnId, "report.pdf")).toEqual({
      ok: false,
      code: "INVALID_VALUE",
    });
  });

  it("stops at 10 files", async () => {
    const made = await setUp();
    const files = [];
    for (let i = 0; i < 11; i++) files.push(await uploaded(tina, made, `${i}.pdf`));
    await ok(add(tina, made, files.slice(0, 9)));
    expect(await add(tina, made, files.slice(9))).toEqual({ ok: false, code: "TOO_MANY_FILES" });
    await ok(add(tina, made, files.slice(9, 10)));
    expect(await value(tina, made)).toHaveLength(10);
  });

  it("attaches nothing when the entry cannot be written", async () => {
    const made = await setUp();
    const file = await uploaded(tina, made);
    audit.fails = true;
    await expect(add(tina, made, [file])).rejects.toThrow("audit is down");
    audit.fails = false;
    expect(await value(tina, made)).toBeUndefined();
  });
});

describe("removing a file from a File column", () => {
  async function withFile() {
    const made = await setUp();
    const file = await uploaded(admin, made);
    await ok(add(admin, made, [file]));
    return { ...made, file };
  }

  it("is allowed to a Technical, also for another person's upload, and recorded", async () => {
    const made = await withFile();
    await ok(removeColumnFile(tina, made.file));

    expect(await value(admin, made)).toBeUndefined();
    expect(await listFiles(admin, made.ticketId)).toEqual([]);
    await expect(downloadFile(admin, made.file)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await entries(made.file, "file.deleted")).toMatchObject([
      {
        actor_id: tina.id,
        before: { name: "report.pdf", size: PDF.length },
        metadata: { ticketId: made.ticketId, columnId: made.columnId, boardId: made.boardId },
      },
    ]);
    // Kept, so that it can be restored.
    expect(await rows("SELECT deleted_at IS NULL AS live FROM file WHERE id = $1", made.file)).toEqual([
      { live: false },
    ]);
    await expect(removeColumnFile(tina, made.file)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("is refused to a User and to another company", async () => {
    const made = await withFile();
    await expect(removeColumnFile(ana, made.file)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(removeColumnFile(bia, made.file)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(removeColumnFile(outsider, made.file)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("removes nothing when the entry cannot be written", async () => {
    const made = await withFile();
    audit.fails = true;
    await expect(removeColumnFile(tina, made.file)).rejects.toThrow("audit is down");
    audit.fails = false;
    expect(await value(tina, made)).toHaveLength(1);
  });

  it("is not needed once the column is removed: its files are hidden from everyone", async () => {
    const made = await withFile();
    await ok(deleteColumn(admin, made.columnId));
    for (const who of [admin, tina, ana]) {
      expect(await listFiles(who, made.ticketId)).toEqual([]);
      await expect(downloadFile(who, made.file)).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    await expect(removeColumnFile(tina, made.file)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("the database itself", () => {
  const remove = (who: Actor, file: string) =>
    withActor(who, (tx) => tx.$queryRaw<{ done: boolean }[]>`SELECT app.remove_column_file(${file}) AS done`);

  it("lets only staff remove, only a column's file", async () => {
    const made = await setUp();
    const file = await uploaded(tina, made);
    await ok(add(tina, made, [file]));
    expect(await remove(ana, file)).toEqual([{ done: false }]);
    expect(await remove(outsider, file)).toEqual([{ done: false }]);

    const plain = await uploaded(tina, made);
    await withActor(tina, (tx) =>
      tx.file.update({ where: { id: plain }, data: { ticketId: made.ticketId, readyAt: new Date() } }),
    );
    expect(await remove(tina, plain)).toEqual([{ done: false }]);
    expect(await remove(tina, file)).toEqual([{ done: true }]);
  });

  it.each([
    ["a User", ana, (made: Made) => made.columnId],
    ["a column of another type", tina, (made: Made) => made.textId],
  ])("does not let %s attach to a column", async (_, who, column) => {
    const made = await setUp();
    const file = await uploaded(who, made);
    await expect(
      withActor(who, (tx) =>
        tx.file.update({
          where: { id: file },
          data: { ticketId: made.ticketId, columnId: column(made), readyAt: new Date() },
        }),
      ),
    ).rejects.toThrow("cannot be attached");
  });
});
