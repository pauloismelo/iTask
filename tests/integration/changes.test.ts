// The change check: a stamp of what a person can see on a board. It says nothing else.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { reloadAction } from "@/app/(app)/w/[workspaceId]/b/[boardId]/actions";
import { GET } from "@/app/api/boards/[boardId]/changes/route";
import { requireActor } from "@/server/actor";
import { auth } from "@/server/auth";
import { boardStamp, ticketIsOpen } from "@/server/boards/changes";
import { type Actor, authDb } from "@/server/db";
import { acceptInvitation, hashToken } from "@/server/invitations/accept-invitation";
import { createComment, deleteComment, updateComment } from "@/server/tickets/comments";
import { createTicket } from "@/server/tickets/service";

const request = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("next/headers", () => ({
  headers: async () => request.headers,
  cookies: async () => ({ set() {} }),
}));

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const id = (name: string) => `${name}-${run}`;
const actor = (name: string): Actor => ({ id: id(name), meta: {} });
const admin = actor("ch-admin");
const ana = actor("ch-ana"); // User of company A
const bia = actor("ch-bia"); // another User of company A
const tina = actor("ch-tina"); // Technical of company A
const boris = actor("ch-boris"); // Technical of company B

const [A, B] = [id("ch-a"), id("ch-b")];
const boardOf = (ws: string) => `${ws}-board`;

async function company(ws: string) {
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [ws]);
  const b = boardOf(ws);
  await owner.query("INSERT INTO board (id, workspace_id, name, position) VALUES ($1, $2, $1, 0)", [b, ws]);
  await owner.query(
    "INSERT INTO board_group (id, workspace_id, board_id, name, color, position) VALUES ($1, $2, $3, 'g', 'blue', 0)",
    [`${b}-group`, ws, b],
  );
  for (const [position, meaning] of ["NEW", "IN_PROGRESS", "WAITING", "RESOLVED", "CLOSED"].entries()) {
    await owner.query(
      `INSERT INTO board_status (id, workspace_id, board_id, name, color, meaning, position)
       VALUES ($1, $2, $3, $1, 'gray', $4::"StatusMeaning", $5)`,
      [`${b}-${meaning}`, ws, b, meaning, position],
    );
  }
}

const stamp = async (who: Actor, board = boardOf(A)) => boardStamp(who, board);
const stamps = () => Promise.all([admin, tina, ana, bia].map((who) => stamp(who)));

async function ticket(requester: Actor, title = "t") {
  const result = await createTicket(requester, boardOf(A), { title });
  if (!result.ok) throw new Error(result.code);
  return result.data.id;
}

async function comment(who: Actor, ticketId: string, data: object) {
  const result = await createComment(who, ticketId, data);
  if (!result.ok) throw new Error(result.code);
  return result.data.id;
}

async function readyFile(ticketId: string, commentId: string | null, uploader: Actor) {
  const fileId = randomUUID();
  await owner.query(
    `INSERT INTO file (id, workspace_id, board_id, ticket_id, comment_id, uploader_id, name, size, content_type,
       storage_key, checked_at, ready_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'a.txt', 1, 'text/plain', $1, now(), now())`,
    [fileId, A, boardOf(A), ticketId, commentId, uploader.id],
  );
  return fileId;
}

beforeAll(async () => {
  await owner.connect();
  for (const [who, role] of [
    [admin, "ADMIN"],
    [ana, "USER"],
    [bia, "USER"],
    [tina, "TECHNICAL"],
    [boris, "TECHNICAL"],
  ] as const) {
    await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $1 || '@example.com', $2::"Role")`, [
      who.id,
      role,
    ]);
  }
  for (const ws of [A, B]) await company(ws);
  for (const [ws, who] of [
    [A, ana],
    [A, bia],
    [A, tina],
    [B, boris],
  ] as const) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, who.id]);
  }
});
afterAll(async () => {
  await owner.end();
  await authDb.$disconnect();
});

describe("what a User's answer follows", () => {
  it("does not move with internal notes, their files or their mentions", async () => {
    const t = await ticket(ana);
    const [before, staffBefore] = [await stamp(ana), await stamp(tina)];

    const note = await comment(tina, t, { body: `secret @ch-admin-${run}`, internal: true, mentions: [admin.id] });
    await readyFile(t, note, tina);
    expect(await stamp(ana)).toBe(before);
    expect(await stamp(tina)).not.toBe(staffBefore);

    await updateComment(tina, note, { body: "secret, edited" });
    await deleteComment(admin, note);
    expect(await stamp(ana)).toBe(before);
  });

  it("does not move with another person's ticket", async () => {
    await ticket(ana);
    const before = await stamp(ana);
    const staffBefore = await stamp(tina);

    const theirs = await ticket(bia);
    const reply = await comment(tina, theirs, { body: "for Bia" });
    await readyFile(theirs, reply, tina);
    await owner.query("UPDATE ticket SET title = 'other', updated_at = now() WHERE id = $1", [theirs]);

    expect(await stamp(ana)).toBe(before);
    expect(await stamp(tina)).not.toBe(staffBefore);
  });
});

describe("what moves the answer", () => {
  it("is the same while nothing changes", async () => {
    await ticket(ana);
    expect(await stamps()).toEqual(await stamps());
  });

  it("moves for whoever can see each kind of change", async () => {
    const t = await ticket(ana);
    const b = boardOf(A);
    const column = randomUUID();
    let previous = await stamps();
    /** Everyone, all four of whom can see it, unless said otherwise. */
    async function moved(what: string, everyone = true) {
      const now = await stamps();
      const changed = now.map((value, i) => value !== previous[i]);
      expect({ what, changed }).toEqual({ what, changed: [true, true, true, everyone] });
      previous = now;
    }
    const sql = (text: string, values: unknown[] = []) => owner.query(text, values);

    await comment(tina, t, { body: "reply" });
    await moved("comment", false);
    const file = await readyFile(t, null, tina);
    await moved("file", false);
    await sql("UPDATE file SET deleted_at = now() WHERE id = $1", [file]);
    await moved("file deleted", false);
    await sql("UPDATE ticket SET title = 'new' WHERE id = $1", [t]);
    await moved("ticket", false);
    const sub = randomUUID();
    await sql(
      `INSERT INTO ticket (id, workspace_id, board_id, group_id, status_id, requester_id, parent_id, title)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 's')`,
      [sub, A, b, `${b}-group`, `${b}-NEW`, tina.id, t],
    );
    await moved("subitem", false);
    await sql("UPDATE ticket SET deleted_at = now() WHERE id = $1", [sub]);
    await moved("subitem deleted", false);
    await sql(
      "INSERT INTO board_column (id, workspace_id, board_id, name, type, position) VALUES ($1, $2, $3, 'c', 'TEXT', 0)",
      [column, A, b],
    );
    await moved("column");
    await sql(
      "INSERT INTO ticket_value (ticket_id, column_id, workspace_id, board_id, text_value) VALUES ($1, $2, $3, $4, 'v')",
      [t, column, A, b],
    );
    await moved("value", false);
    await sql("DELETE FROM ticket_value WHERE ticket_id = $1", [t]);
    await moved("value cleared", false);
    await sql("UPDATE board_status SET name = 'renamed' WHERE id = $1", [`${b}-NEW`]);
    await moved("status");
    // Bia has no ticket in a new group, and Ana none either: only staff see it.
    await sql(
      "INSERT INTO board_group (id, workspace_id, board_id, name, color, position) VALUES ($1, $2, $3, 'h', 'red', 1)",
      [randomUUID(), A, b],
    );
    const [adminNow, tinaNow, anaNow] = await stamps();
    expect([adminNow !== previous[0], tinaNow !== previous[1], anaNow === previous[2]]).toEqual([true, true, true]);
    previous = await stamps();
    await sql("UPDATE board_group SET name = 'renamed' WHERE id = $1", [`${b}-group`]);
    const afterGroup = await stamps();
    expect(afterGroup.slice(0, 3).every((value, i) => value !== previous[i])).toBe(true);
    previous = afterGroup;
    const said = await comment(tina, t, { body: "hello" });
    await moved("another comment", false);
    await updateComment(tina, said, { body: `hello @ch-admin-${run}`, mentions: [admin.id] });
    await moved("comment edited, with a mention", false);
    await deleteComment(admin, said);
    await moved("comment deleted", false);
    await sql("UPDATE comment SET deleted_at = NULL WHERE id = $1", [said]);
    await moved("comment restored", false);
    await sql("UPDATE ticket SET deleted_at = NULL WHERE id = $1", [sub]);
    await moved("subitem restored", false);
    const files = randomUUID();
    await sql(
      "INSERT INTO board_column (id, workspace_id, board_id, name, type, position) VALUES ($1, $2, $3, 'f', 'FILE', 1)",
      [files, A, b],
    );
    await moved("File column");
    await sql(
      `INSERT INTO file (id, workspace_id, board_id, ticket_id, column_id, uploader_id, name, size, content_type,
         storage_key, checked_at, ready_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'b.txt', 1, 'text/plain', $1, now(), now())`,
      [randomUUID(), A, b, t, files, tina.id],
    );
    await moved("file in a column", false);
    await sql("UPDATE board SET name = 'renamed' WHERE id = $1", [b]);
    await moved("board");
    await sql("UPDATE workspace SET name = name || ' Inc' WHERE id = $1", [A]);
    await moved("company");
  });
});

describe("the open ticket", () => {
  it("is not there for a User when it is another person's, nor on another board", async () => {
    const theirs = await ticket(bia);

    expect(await ticketIsOpen(bia, boardOf(A), theirs)).toBe(true);
    expect(await ticketIsOpen(tina, boardOf(A), theirs)).toBe(true);
    expect(await ticketIsOpen(ana, boardOf(A), theirs)).toBe(false);
    expect(await ticketIsOpen(boris, boardOf(A), theirs)).toBe(false);
    expect(await ticketIsOpen(tina, boardOf(B), theirs)).toBe(false);
  });
});

describe("who gets an answer", () => {
  it("gives another company, a deleted board and a missing one the same nothing", async () => {
    expect(await stamp(boris)).toBeNull();
    expect(await stamp(boris, "no-such-board")).toBeNull();
    expect(await stamp(admin, "no-such-board")).toBeNull();

    await owner.query("UPDATE board SET deleted_at = now() WHERE id = $1", [boardOf(B)]);
    expect(await stamp(boris, boardOf(B))).toBeNull();
    expect(await stamp(admin, boardOf(B))).toBeNull();
    await owner.query("UPDATE board SET deleted_at = NULL WHERE id = $1", [boardOf(B)]);
    expect(await stamp(boris, boardOf(B))).not.toBeNull();
  });
});

describe("when access goes away", () => {
  it("leaves only Administrators with an archived company", async () => {
    await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [A]);

    expect(await stamp(admin)).not.toBeNull();
    for (const who of [tina, ana]) expect(await stamp(who)).toBeNull();
    await owner.query("UPDATE workspace SET archived_at = NULL WHERE id = $1", [A]);
  });

  it("gives nothing once access to the company is removed", async () => {
    await owner.query("DELETE FROM workspace_member WHERE workspace_id = $1 AND user_id = $2", [A, bia.id]);

    expect(await stamp(bia)).toBeNull();
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [A, bia.id]);
  });
});

describe("the route", () => {
  const password = "correct horse battery";
  let cookie = "";
  let userId = "";

  beforeAll(async () => {
    const token = randomUUID();
    const email = `ch-route-${run}@example.com`;
    await owner.query(
      `INSERT INTO invitation (id, email, role, token_hash, expires_at)
       VALUES ($1, $2, 'ADMIN', $3, now() + interval '1 day')`,
      [id("ch-route"), email, hashToken(token)],
    );
    ({ userId } = await acceptInvitation({ token, name: "route", password, privacyNoticeVersion: "test" }, {}));
    const response = await auth.api.signInEmail({ body: { email, password }, asResponse: true });
    cookie = response.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
  });

  const ask = async (boardId: string, withCookie = true, query = "") => {
    request.headers = new Headers(withCookie ? { cookie } : {});
    return GET(new Request(`http://itask.test/${query}`), { params: Promise.resolve({ boardId }) });
  };
  const written = async () =>
    (
      await owner.query(
        `SELECT (SELECT count(*) FROM audit_event WHERE actor_id = $1)::int AS audit,
                (SELECT count(*) FROM activity_event WHERE actor_id = $1)::int AS activity`,
        [userId],
      )
    ).rows[0];
  // Old enough that any ordinary use of the session would push it further.
  const ageSession = async () =>
    owner.query("UPDATE session SET expires_at = now() + interval '1 day' WHERE user_id = $1", [userId]);
  const expiry = async () =>
    (await owner.query("SELECT expires_at FROM session WHERE user_id = $1", [userId])).rows[0].expires_at as Date;

  it("answers with the stamp alone, not to be kept", async () => {
    const response = await ask(boardOf(A));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ stamp: await stamp({ id: userId, meta: {} }) });
  });

  it("answers 401 without a session and 404 without a board", async () => {
    expect((await ask(boardOf(A), false)).status).toBe(401);
    expect((await ask("no-such-board")).status).toBe(404);
    expect((await ask("x".repeat(500))).status).toBe(404);
  });

  it("says whether the open ticket is still there, writing nothing when it is not", async () => {
    const t = await ticket(ana);
    const open = async (ticketId: string) => (await (await ask(boardOf(A), true, `?ticket=${ticketId}`)).json()).open;
    const before = await written();

    expect(await open(t)).toBe(true);
    expect(await open("no-such-ticket")).toBe(false);
    // An Administrator reads deleted tickets, but their panel closes all the same.
    await owner.query("UPDATE ticket SET deleted_at = now() WHERE id = $1", [t]);
    expect(await open(t)).toBe(false);
    expect(await written()).toEqual(before);
  });

  it("writes nothing, even when refused", async () => {
    const before = await written();
    await ask(boardOf(A));
    await ask("no-such-board");

    expect(await written()).toEqual(before);
  });

  it("does not extend the session, though other requests do", async () => {
    await ageSession();
    const before = await expiry();
    expect((await ask(boardOf(A))).status).toBe(200);
    expect(await expiry()).toEqual(before);

    request.headers = new Headers({ cookie });
    await requireActor();
    expect((await expiry()).getTime()).toBeGreaterThan(before.getTime());
  });

  it("does not extend it either when the screen is drawn again", async () => {
    await ageSession();
    const before = await expiry();
    request.headers = new Headers({ cookie });

    await reloadAction();

    expect(await expiry()).toEqual(before);
  });

  it("answers 401 to a deactivated person", async () => {
    await owner.query('UPDATE "user" SET deactivated_at = now() WHERE id = $1', [userId]);

    expect((await ask(boardOf(A))).status).toBe(401);
  });
});
