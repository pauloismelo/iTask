// Deleting and restoring files, and the daily removal of uploads nobody attached.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createColumn, deleteColumn } from "@/server/boards/columns";
import { createBoard } from "@/server/boards/service";
import { listTrash } from "@/server/boards/trash";
import { type Actor, runMaintenance, withActor } from "@/server/db";
import { addColumnFiles } from "@/server/files/column";
import { attachFiles, checkUpload, downloadFile, listFiles, requestUpload } from "@/server/files/service";
import { deleteFile, restoreFile } from "@/server/files/trash";
import { storage } from "@/server/storage";
import { createComment, deleteComment, listComments, restoreComment } from "@/server/tickets/comments";
import { createTicket, getTicket } from "@/server/tickets/service";
import { deleteTicket } from "@/server/tickets/trash";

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
const admin = actor("ft-admin");
const ana = actor("ft-ana");
const tina = actor("ft-tina");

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
  const ws = id(`ft-${randomUUID().slice(0, 6)}`);
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [ws]);
  for (const person of [ana, tina]) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, person.id]);
  }
  const boardId = (await ok(createBoard(admin, ws, { name: "Support", folderId: null }))).id;
  const columnId = (await ok(createColumn(admin, boardId, { name: "Evidence", type: "FILE" }))).id;
  const ticketId = (await ok(createTicket(ana, boardId, { title: "Printer" }))).id;
  return { ws, boardId, columnId, ticketId };
}
type Made = Awaited<ReturnType<typeof setUp>>;

/** Sent and checked, not attached. */
async function uploaded(who: Actor, made: Made, name = "report.pdf") {
  const to = { boardId: made.boardId, ticketId: made.ticketId };
  const upload = await ok(requestUpload(who, to, { name, size: PDF.length }));
  const headers = { "Content-Type": upload.type };
  expect((await fetch(upload.url, { method: "PUT", headers, body: PDF })).status).toBe(200);
  await ok(checkUpload(who, upload.id));
  return upload.id;
}

const attach = (who: Actor, made: Made, file: string) =>
  withActor(who, (tx) => attachFiles(tx, who, [file], { ticketId: made.ticketId }));

/** A file attached to the ticket itself, as at creation. */
async function onTicket(made: Made, name?: string) {
  const file = await uploaded(ana, made, name);
  await attach(ana, made, file);
  return file;
}
async function inColumn(made: Made, name?: string) {
  const file = await uploaded(tina, made, name);
  await ok(addColumnFiles(tina, made.ticketId, made.columnId, { files: [file] }));
  return file;
}
async function inComment(made: Made) {
  const file = await uploaded(ana, made);
  const commentId = (await ok(createComment(ana, made.ticketId, { body: "Here", files: [file] }))).id;
  return { file, commentId };
}

const names = async (who: Actor, made: Made) => (await listFiles(who, made.ticketId)).map((f) => f.name);
const inTrash = async (made: Made) => (await listTrash(admin, made.ws)).files.map((f) => f.id);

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

describe("deleting a file", () => {
  it("hides it from everyone, keeps it, and records it", async () => {
    const made = await setUp();
    const { file, commentId } = await inComment(made);
    await ok(deleteFile(admin, file));

    for (const who of [admin, tina, ana]) {
      expect(await names(who, made)).toEqual([]);
      const [comment] = await listComments(who, made.ticketId);
      expect(comment).toMatchObject({ id: commentId, files: [] });
      await expect(downloadFile(who, file)).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    expect(await inTrash(made)).toEqual([file]);
    expect(await entries(file, "file.deleted")).toMatchObject([
      {
        actor_id: admin.id,
        workspace_id: made.ws,
        before: { name: "report.pdf", size: PDF.length },
        metadata: { ticketId: made.ticketId, boardId: made.boardId, number: 1 },
      },
    ]);
    await expect(deleteFile(admin, file)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("is refused to a Technical and a User", async () => {
    const made = await setUp();
    const file = await onTicket(made);
    for (const who of [tina, ana]) {
      await expect(deleteFile(who, file)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(await names(admin, made)).toEqual(["report.pdf"]);
  });

  it("is refused in an archived company, and undone when the entry cannot be written", async () => {
    const made = await setUp();
    const file = await onTicket(made);
    audit.fails = true;
    await expect(deleteFile(admin, file)).rejects.toThrow("audit is down");
    audit.fails = false;
    expect(await names(admin, made)).toEqual(["report.pdf"]);

    await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [made.ws]);
    expect(await deleteFile(admin, file)).toEqual({ ok: false, code: "ARCHIVED" });
  });
});

describe("restoring a file", () => {
  it("puts a column's file back where it was, and records it", async () => {
    const made = await setUp();
    const file = await inColumn(made);
    await ok(deleteFile(admin, file));
    await ok(restoreFile(admin, file));

    expect((await getTicket(ana, made.ticketId)).values[made.columnId]).toMatchObject([{ id: file }]);
    expect(await inTrash(made)).toEqual([]);
    expect(await entries(file, "file.restored")).toMatchObject([{ actor_id: admin.id, workspace_id: made.ws }]);
    // Doing it again changes nothing.
    await ok(restoreFile(admin, file));
    expect(await entries(file, "file.restored")).toHaveLength(1);
  });

  it("is refused to everyone but an Administrator, and undone without its entry", async () => {
    const made = await setUp();
    const file = await onTicket(made);
    await ok(deleteFile(admin, file));
    for (const who of [tina, ana]) {
      await expect(restoreFile(who, file)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    audit.fails = true;
    await expect(restoreFile(admin, file)).rejects.toThrow("audit is down");
    audit.fails = false;
    expect(await names(admin, made)).toEqual([]);
  });

  it("waits for a deleted comment, and a restored comment keeps a deleted file deleted", async () => {
    const made = await setUp();
    const { file, commentId } = await inComment(made);
    await ok(deleteFile(admin, file));
    await ok(deleteComment(admin, commentId));
    expect(await inTrash(made)).toEqual([]);
    expect(await restoreFile(admin, file)).toEqual({ ok: false, code: "COMMENT_DELETED" });

    await ok(restoreComment(admin, commentId));
    expect(await names(admin, made)).toEqual([]);
    expect(await inTrash(made)).toEqual([file]);
  });

  it("waits for a deleted ticket", async () => {
    const made = await setUp();
    const file = await onTicket(made);
    await ok(deleteFile(admin, file));
    await ok(deleteTicket(admin, made.ticketId));
    expect(await inTrash(made)).toEqual([]);
    expect(await restoreFile(admin, file)).toEqual({ ok: false, code: "PARENT_DELETED" });
  });

  it("is not possible once the column was removed", async () => {
    const made = await setUp();
    const file = await inColumn(made);
    await ok(deleteFile(admin, file));
    await ok(deleteColumn(admin, made.columnId));
    expect(await inTrash(made)).toEqual([]);
    expect(await restoreFile(admin, file)).toEqual({ ok: false, code: "COLUMN_DELETED" });
  });

  it("does not put an eleventh file in a column", async () => {
    const made = await setUp();
    const first = await inColumn(made);
    await ok(deleteFile(admin, first));
    for (let i = 0; i < 10; i++) await inColumn(made, `${i}.pdf`);
    expect(await restoreFile(admin, first)).toEqual({ ok: false, code: "TOO_MANY_FILES" });
  });
});

describe("uploads nobody attached", () => {
  async function age(file: string, hours: number) {
    // Nothing may change when a file was made, except this test.
    await owner.query("BEGIN");
    await owner.query("SET LOCAL session_replication_role = replica");
    await owner.query("UPDATE file SET created_at = now() - make_interval(hours => $2) WHERE id = $1", [file, hours]);
    await owner.query("COMMIT");
  }
  const record = async (file: string) =>
    (await rows("SELECT storage_key FROM file WHERE id = $1", file))[0]?.storage_key as string | undefined;

  it("are removed after 24 hours, record and bytes, and nothing else is", async () => {
    const made = await setUp();
    const stale = await uploaded(ana, made);
    const recent = await uploaded(ana, made);
    const attached = await onTicket(made);
    const [staleKey, attachedKey] = [await record(stale), await record(attached)];
    await age(stale, 25);
    await age(recent, 23);
    await age(attached, 25);

    const { removedUploads } = await runMaintenance();

    expect(removedUploads).toBeGreaterThanOrEqual(1);
    expect(await record(stale)).toBeUndefined();
    expect(await storage.size(`files/${staleKey}`)).toBeNull();
    expect(await record(recent)).toBeDefined();
    expect(await record(attached)).toBeDefined();
    expect(await storage.size(`files/${attachedKey}`)).toBe(PDF.length);
  });

  it("keep their record when storage fails, to be tried again", async () => {
    const made = await setUp();
    const stale = await uploaded(ana, made);
    await age(stale, 25);
    const broken = vi.spyOn(storage, "remove").mockRejectedValue(new Error("storage is down"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    expect((await runMaintenance()).failedUploads).toBeGreaterThanOrEqual(1);
    expect(await record(stale)).toBeDefined();
    broken.mockRestore();
    logged.mockRestore();
    await runMaintenance();
    expect(await record(stale)).toBeUndefined();
  });

  it("can no longer be attached after 23 hours, so none is removed while being attached", async () => {
    const made = await setUp();
    const file = await uploaded(ana, made);
    await age(file, 23);
    await expect(attach(ana, made, file)).rejects.toThrow();
    await expect(
      withActor(ana, (tx) => tx.file.update({ where: { id: file }, data: { ticketId: made.ticketId, readyAt: new Date() } })),
    ).rejects.toThrow("cannot be attached");
  });
});
