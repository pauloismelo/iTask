// Isolation and rules of comments and mentions, enforced by the database whatever a service does.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authDb, type Actor, withActor } from "@/server/db";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const id = (name: string) => `${name}-${run}`;
const actor = (name: string): Actor => ({ id: id(name), meta: {} });
const admin = actor("ci-admin");
const otherAdmin = actor("ci-admin2");
const ana = actor("ci-ana"); // User of company A, requester of most tickets here
const bia = actor("ci-bia"); // another User of company A
const tina = actor("ci-tina"); // Technical of company A
const tom = actor("ci-tom"); // Technical of company A
const boris = actor("ci-boris"); // Technical of company B

const [A, B, OLD] = [id("ci-a"), id("ci-b"), id("ci-old")];
const boardOf = (ws: string) => `${ws}-board`;
const status = (ws: string, meaning: string) => `${boardOf(ws)}-${meaning}`;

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
      [status(ws, meaning), ws, b, meaning, position],
    );
  }
}

/** A ticket made for one test, so no test depends on what another left behind. */
async function ticket(
  options: { ws?: string; meaning?: string; requester?: Actor; assignee?: Actor; parent?: string } = {},
) {
  const { ws = A, meaning = "NEW", requester = ana, assignee, parent } = options;
  const ticketId = randomUUID();
  await owner.query(
    `INSERT INTO ticket (id, workspace_id, board_id, group_id, status_id, requester_id, assignee_id, parent_id, title)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 't')`,
    [ticketId, ws, boardOf(ws), `${boardOf(ws)}-group`, status(ws, meaning), requester.id, assignee?.id, parent],
  );
  return ticketId;
}

const statusOf = async (ticketId: string) =>
  (await owner.query("SELECT status_id FROM ticket WHERE id = $1", [ticketId])).rows[0].status_id as string;

const comment = (who: Actor, ticketId: string, data: Record<string, unknown> = {}) =>
  withActor(who, (tx) =>
    tx.comment.create({ data: { workspaceId: A, ticketId, authorId: who.id, body: "hello", ...data } }),
  );
const change = (who: Actor, commentId: string, data: Record<string, unknown>) =>
  withActor(who, (tx) => tx.comment.updateMany({ where: { id: commentId }, data })).then((r) => r.count);
const bodies = async (who: Actor, ticketId: string) =>
  (await withActor(who, (tx) => tx.comment.findMany({ where: { ticketId } }))).map((c) => c.body).sort();
const mention = (who: Actor, commentId: string, person: Actor) =>
  withActor(who, (tx) =>
    tx.commentMention.createMany({ data: [{ commentId, userId: person.id, workspaceId: A }] }),
  );
const names = async (who: Actor, ...people: Actor[]) =>
  (await withActor(who, (tx) => tx.user.findMany({ where: { id: { in: people.map((p) => p.id) } } })))
    .map((u) => u.id)
    .sort();

beforeAll(async () => {
  await owner.connect();
  for (const [who, role] of [
    [admin, "ADMIN"],
    [otherAdmin, "ADMIN"],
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
  for (const ws of [A, B, OLD]) await company(ws);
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
});
afterAll(async () => {
  await owner.end();
  await authDb.$disconnect();
});

describe("who reads comments", () => {
  it("hides internal notes and other people's tickets from a User", async () => {
    const t = await ticket();
    await comment(tina, t, { body: "reply" });
    await comment(tina, t, { body: "secret", internal: true });

    expect(await bodies(ana, t)).toEqual(["reply"]);
    expect(await withActor(ana, (tx) => tx.comment.count({ where: { ticketId: t } }))).toBe(1);
    expect(await bodies(bia, t)).toEqual([]);
    expect(await bodies(tom, t)).toEqual(["reply", "secret"]);
    expect(await bodies(admin, t)).toEqual(["reply", "secret"]);
    expect(await bodies(boris, t)).toEqual([]);
    expect(await bodies({ id: "", meta: {} }, t)).toEqual([]);
  });
  it("shows a User the comments on the subitems of their tickets", async () => {
    const sub = await ticket({ requester: tina, parent: await ticket() });
    await comment(tina, sub, { body: "on the subitem" });
    expect(await bodies(ana, sub)).toEqual(["on the subitem"]);
    expect(await bodies(bia, sub)).toEqual([]);
  });
  it("hides deleted comments, and comments of deleted tickets, from everyone but Administrators", async () => {
    const t = await ticket();
    const gone = await comment(tina, t, { body: "gone" });
    await change(admin, gone.id, { deletedAt: new Date() });
    for (const who of [ana, tina]) expect(await bodies(who, t)).toEqual([]);
    expect(await bodies(admin, t)).toEqual(["gone"]);

    await change(admin, gone.id, { deletedAt: null });
    await owner.query("UPDATE ticket SET deleted_at = now() WHERE id = $1", [t]);
    for (const who of [ana, tina]) expect(await bodies(who, t)).toEqual([]);
  });
});

describe("who writes comments", () => {
  it("lets a User comment only on their own tickets and subitems, and never internally", async () => {
    const t = await ticket();
    const sub = await ticket({ requester: tina, parent: t });
    await expect(comment(ana, t)).resolves.toBeTruthy();
    await expect(comment(ana, sub)).resolves.toBeTruthy();
    await expect(comment(bia, t)).rejects.toThrow();
    await expect(comment(ana, t, { internal: true })).rejects.toThrow();
  });
  it("lets staff comment in their companies only, in their own name", async () => {
    const t = await ticket();
    await expect(comment(tina, t, { internal: true })).resolves.toBeTruthy();
    await expect(comment(admin, t)).resolves.toBeTruthy();
    await expect(comment(boris, t)).rejects.toThrow();
    await expect(comment(tina, t, { authorId: tom.id })).rejects.toThrow();
  });
  it("keeps a comment in its ticket's company", async () => {
    await expect(comment(admin, await ticket(), { workspaceId: B })).rejects.toThrow();
  });
  it("refuses a comment on anything deleted, even from an Administrator", async () => {
    const parent = await ticket();
    const sub = await ticket({ requester: tina, parent });
    await owner.query("UPDATE ticket SET deleted_at = now() WHERE id = $1", [parent]);
    await expect(comment(admin, parent)).rejects.toThrow();
    await expect(comment(admin, sub)).rejects.toThrow();
  });
  it("is closed to everyone in an archived company", async () => {
    const t = await ticket({ ws: OLD });
    const made = await comment(tina, t, { workspaceId: OLD });
    await owner.query("UPDATE workspace SET archived_at = now() WHERE id = $1", [OLD]);
    for (const who of [ana, tina, admin]) {
      await expect(comment(who, t, { workspaceId: OLD })).rejects.toThrow();
    }
    expect(await change(tina, made.id, { body: "changed" })).toBe(0);
    expect(await change(admin, made.id, { deletedAt: new Date() })).toBe(0);
  });
  it("limits the text to 10,000 characters", async () => {
    const t = await ticket();
    await expect(comment(tina, t, { body: "x".repeat(10_000) })).resolves.toBeTruthy();
    await expect(comment(tina, t, { body: "x".repeat(10_001) })).rejects.toThrow();
  });
});

describe("a comment and the status", () => {
  it.each([
    ["WAITING", "IN_PROGRESS"],
    ["RESOLVED", "IN_PROGRESS"],
    ["NEW", "NEW"],
    ["IN_PROGRESS", "IN_PROGRESS"],
  ])("from a User on a %s ticket leaves it %s", async (from, to) => {
    const t = await ticket({ meaning: from });
    const made = await comment(ana, t);
    expect(await statusOf(t)).toBe(status(A, to));
    expect(made.previousStatusId).toBe(from === to ? null : status(A, from));
  });
  it("from a User on a Closed ticket is refused", async () => {
    const t = await ticket({ meaning: "CLOSED" });
    await expect(comment(ana, t)).rejects.toThrow();
    expect(await statusOf(t)).toBe(status(A, "CLOSED"));
  });
  it("from a User on a subitem changes the subitem, never its ticket", async () => {
    const parent = await ticket({ meaning: "WAITING" });
    const sub = await ticket({ requester: tina, parent, meaning: "RESOLVED" });
    await comment(ana, sub);
    expect(await statusOf(sub)).toBe(status(A, "IN_PROGRESS"));
    expect(await statusOf(parent)).toBe(status(A, "WAITING"));
  });
  it("from a User on a subitem of a Closed ticket is refused", async () => {
    const sub = await ticket({ requester: tina, parent: await ticket({ meaning: "CLOSED" }) });
    await expect(comment(ana, sub)).rejects.toThrow();
  });
  it("moves the ticket once when two arrive at the same moment", async () => {
    const t = await ticket({ meaning: "WAITING" });
    const made = await Promise.all([comment(ana, t), comment(ana, t)]);
    expect(made.map((c) => c.previousStatusId).filter(Boolean)).toEqual([status(A, "WAITING")]);
  });
  it.each(["WAITING", "RESOLVED", "CLOSED"])("from staff leaves a %s ticket as it is", async (meaning) => {
    const t = await ticket({ meaning });
    for (const who of [tina, admin]) {
      const made = await comment(who, t, { previousStatusId: status(A, "NEW") });
      expect(made.previousStatusId).toBeNull();
    }
    expect(await statusOf(t)).toBe(status(A, meaning));
  });
  it("from someone who cannot see the ticket changes nothing and says nothing about it", async () => {
    const t = await ticket({ meaning: "WAITING" });
    await expect(comment(bia, t)).rejects.toThrow(/row-level security/);
    expect(await statusOf(t)).toBe(status(A, "WAITING"));
    const closed = await ticket({ meaning: "CLOSED" });
    await expect(comment(bia, closed)).rejects.toThrow(/row-level security/);
  });
});

describe("changing comments", () => {
  it("lets only the author edit the text", async () => {
    const made = await comment(tina, await ticket());
    expect(await change(tina, made.id, { body: "better", editedAt: new Date() })).toBe(1);
    expect(await change(tom, made.id, { body: "mine" })).toBe(0);
    await expect(change(admin, made.id, { body: "mine" })).rejects.toThrow();
    expect(await change(ana, made.id, { body: "mine" })).toBe(0);
  });
  it("stops a User from editing once the ticket is Closed, but not staff", async () => {
    const t = await ticket();
    const [mine, theirs] = [await comment(ana, t), await comment(tina, t)];
    expect(await change(ana, mine.id, { body: "before closing" })).toBe(1);
    await owner.query("UPDATE ticket SET status_id = $2 WHERE id = $1", [t, status(A, "CLOSED")]);
    await expect(change(ana, mine.id, { body: "after closing" })).rejects.toThrow();
    expect(await change(tina, theirs.id, { body: "after closing" })).toBe(1);
  });
  it("lets only an Administrator delete and restore", async () => {
    const t = await ticket();
    const made = await comment(tina, t);
    await expect(change(tina, made.id, { deletedAt: new Date() })).rejects.toThrow();
    expect(await change(admin, made.id, { deletedAt: new Date() })).toBe(1);
    expect(await change(admin, made.id, { deletedAt: null })).toBe(1);
  });
  it.each([
    ["internal mark", { internal: false }],
    ["author", { authorId: tom.id }],
    ["ticket", { ticketId: "another" }],
    ["date", { createdAt: new Date(0) }],
  ])("never changes a comment's %s", async (_, data) => {
    const made = await comment(admin, await ticket(), { internal: true });
    await expect(change(admin, made.id, data)).rejects.toThrow();
  });
  it("cannot be erased", async () => {
    const made = await comment(admin, await ticket());
    await expect(withActor(admin, (tx) => tx.comment.deleteMany({ where: { id: made.id } }))).rejects.toThrow();
  });
});

describe("mentions", () => {
  it("lets staff mention anyone who can see the comment", async () => {
    const t = await ticket();
    const open = await comment(tina, t);
    for (const who of [ana, tom, otherAdmin]) await expect(mention(tina, open.id, who)).resolves.toBeTruthy();
    for (const who of [bia, boris]) await expect(mention(tina, open.id, who)).rejects.toThrow();

    const note = await comment(tina, t, { internal: true });
    await expect(mention(tina, note.id, tom)).resolves.toBeTruthy();
    await expect(mention(tina, note.id, ana)).rejects.toThrow();
  });
  it("lets a User mention only people already in the ticket", async () => {
    const t = await ticket({ assignee: tina });
    await comment(admin, t);
    await comment(otherAdmin, t, { internal: true });
    const mine = await comment(ana, t);

    for (const who of [tina, admin]) await expect(mention(ana, mine.id, who)).resolves.toBeTruthy();
    for (const who of [tom, otherAdmin, bia]) await expect(mention(ana, mine.id, who)).rejects.toThrow();
  });
  it("counts someone mentioned in a comment the User sees as already there", async () => {
    const t = await ticket();
    const reply = await comment(tina, t);
    await mention(tina, reply.id, tom);
    const mine = await comment(ana, t);
    await expect(mention(ana, mine.id, tom)).resolves.toBeTruthy();
  });
  it("lets a User on a subitem mention who is in it or in its ticket, and not the other way around", async () => {
    const parent = await ticket({ assignee: tina });
    const sub = await ticket({ requester: tina, assignee: tom, parent });
    await comment(admin, parent);
    await comment(otherAdmin, parent, { internal: true });
    const onSub = await comment(ana, sub);

    for (const who of [tom, tina, admin]) await expect(mention(ana, onSub.id, who)).resolves.toBeTruthy();
    for (const who of [otherAdmin, bia]) await expect(mention(ana, onSub.id, who)).rejects.toThrow();

    // Whoever is only in a subitem is not in the ticket.
    const onParent = await comment(ana, parent);
    await expect(mention(ana, onParent.id, tom)).rejects.toThrow();
  });
  it("belongs to the comment's author", async () => {
    const made = await comment(tina, await ticket());
    await expect(mention(tom, made.id, tina)).rejects.toThrow();
    await mention(tina, made.id, tom);
    const remove = (who: Actor) =>
      withActor(who, (tx) => tx.commentMention.deleteMany({ where: { commentId: made.id } })).then((r) => r.count);
    expect(await remove(tom)).toBe(0);
    expect(await remove(tina)).toBe(1);
  });
  it("is hidden with its internal note", async () => {
    const note = await comment(tina, await ticket(), { internal: true });
    await mention(tina, note.id, tom);
    const seen = (who: Actor) =>
      withActor(who, (tx) => tx.commentMention.count({ where: { commentId: note.id } }));
    expect(await seen(tom)).toBe(1);
    expect(await seen(ana)).toBe(0);
  });
});

describe("naming people", () => {
  it("lets a User name the authors and the mentioned of what they see, and nobody else", async () => {
    // Administrators belong to no company, so only the comments can give their names away.
    const author = actor("ci-author");
    const mentioned = actor("ci-mentioned");
    const hidden = actor("ci-hidden");
    for (const who of [author, mentioned, hidden]) {
      await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $1 || '@example.com', 'ADMIN')`, [
        who.id,
      ]);
    }
    const t = await ticket();
    const reply = await comment(author, t);
    await mention(author, reply.id, mentioned);
    await comment(hidden, t, { internal: true });

    expect(await names(ana, author, mentioned, hidden)).toEqual([author.id, mentioned.id].sort());
    expect(await names(bia, author, mentioned, hidden)).toEqual([]);
  });
});
