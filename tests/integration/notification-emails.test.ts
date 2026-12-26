// The emails of what stayed unread: when they go, to whom, and only once.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/cron/notify/route";
import { createBoard } from "@/server/boards/service";
import { type Actor, authDb } from "@/server/db";
import type { Email } from "@/server/email";
import { sendNotificationEmails } from "@/server/notifications/emails";
import { setEmailSetting } from "@/server/notifications/settings";
import { markTicketRead } from "@/server/notifications/service";
import { createComment } from "@/server/tickets/comments";
import { createTicket } from "@/server/tickets/service";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const id = (name: string) => `${name}-${run}`;
const actor = (name: string): Actor => ({ id: id(name), meta: {} });
const admin = actor("snd-admin");
const tina = actor("snd-tina");
const ana = actor("snd-ana");
const address = (who: Actor) => `${who.id}@example.com`;

async function ok<T>(promise: Promise<{ ok: true; data: T } | { ok: false; code: string }>) {
  const result = await promise;
  if (!result.ok) throw new Error(result.code);
  return result.data;
}

let ws: string;
let boardId: string;
let sent: Email[];
let failing = false;

/** What concerns this file's company. Its people also hear of other files' tickets, as Administrators do. */
const ours = (email: Email) => email.to.includes(run) && email.subject.includes(ws);
async function send() {
  sent = [];
  await sendNotificationEmails({
    send: async (email) => {
      if (failing) throw Object.assign(new Error(`no route to ${email.to}`), { code: "ECONNECTION" });
      sent.push(email);
    },
  });
  return sent.filter(ours).sort((a, b) => a.to.localeCompare(b.to));
}

const age = (ticket: string, minutes = 11) =>
  owner.query("UPDATE notification SET created_at = now() - make_interval(mins => $2) WHERE ticket_id = $1", [
    ticket,
    minutes,
  ]);
const open = async (title = "Printer") => (await ok(createTicket(ana, boardId, { title }))).id;
const comment = (ticket: string, body: string) =>
  ok(createComment(tina, ticket, { body, internal: false, mentions: [], files: [] }));

beforeAll(async () => {
  await owner.connect();
  for (const [person, role] of [
    [admin, "ADMIN"],
    [tina, "TECHNICAL"],
    [ana, "USER"],
  ] as const) {
    await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $1 || '@example.com', $2::"Role")`, [
      person.id,
      role,
    ]);
  }
  ws = id("snd-company");
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [ws]);
  for (const person of [tina, ana]) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, person.id]);
  }
  boardId = (await ok(createBoard(admin, ws, { name: "Support", folderId: null }))).id;
});
beforeEach(() => {
  failing = false;
});
afterAll(async () => {
  await owner.end();
  await authDb.$disconnect();
});

describe("notification emails", () => {
  it("wait ten minutes, then go once, with a link and without the comment's text", async () => {
    const ticket = await open();
    await age(ticket, 9);
    expect(await send()).toEqual([]);

    await age(ticket);
    const emails = await send();

    expect(emails.map((e) => e.to)).toEqual([address(admin), address(tina)]);
    expect(emails[1].subject).toContain("Printer");
    expect(emails[1].subject).toContain(ws);
    expect(emails[1].text).toContain(`${ana.id} opened a ticket`);
    expect(emails[1].text).toContain(`/w/${ws}/b/${boardId}/t/${ticket}`);
    expect(emails[1].text).toContain("/account");
    expect(await send()).toEqual([]);
  });

  it("put what waits for one person about one ticket in one email", async () => {
    const ticket = await open();
    await age(ticket);
    await send();
    await comment(ticket, "secret words");
    await comment(ticket, "more secret words");
    await age(ticket);

    const [email, ...others] = await send();

    expect(others).toEqual([]);
    expect(email.to).toBe(address(ana));
    expect(email.text.match(/commented/g)).toHaveLength(2);
    expect(email.text).not.toContain("secret words");
  });

  it("are not sent for what was read, nor to who turned them off or lost the access", async () => {
    const read = await open("Read one");
    await markTicketRead(tina, read);
    await markTicketRead(admin, read);
    await age(read);
    expect(await send()).toEqual([]);

    await setEmailSetting(tina, { email: false });
    const off = await open("Switched off");
    await age(off);
    expect((await send()).map((e) => e.to)).toEqual([address(admin)]);
    await setEmailSetting(tina, { email: true });
    expect(await send()).toEqual([]);

    const gone = await open("Gone");
    await markTicketRead(admin, gone);
    await age(gone);
    await owner.query("DELETE FROM workspace_member WHERE workspace_id = $1 AND user_id = $2", [ws, tina.id]);
    expect(await send()).toEqual([]);
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, tina.id]);
    expect(await send()).toEqual([]);
  });

  it("go at once for an SLA alert, also to who turned notification emails off", async () => {
    const ticket = await open("Missed");
    await markTicketRead(admin, ticket);
    await markTicketRead(tina, ticket);
    await setEmailSetting(tina, { email: false });
    await owner.query(
      `INSERT INTO notification (user_id, ticket_id, workspace_id, kind, clock, txid)
       VALUES ($1, $2, $3, 'SLA_BREACH', 'response', 1)`,
      [tina.id, ticket, ws],
    );

    const [email, ...others] = await send();

    expect(others).toEqual([]);
    expect(email.to).toBe(address(tina));
    expect(email.text).toContain("First response: SLA missed");
    expect(email.text).not.toContain("/account");
    await setEmailSetting(tina, { email: true });
  });

  it("are tried at three checks, and the failure is logged without the address", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const ticket = await open("Failing");
    await markTicketRead(admin, ticket);
    await age(ticket);
    failing = true;
    const claimed = async () =>
      (await owner.query("SELECT max(email_tries) AS n FROM notification WHERE ticket_id = $1", [ticket])).rows[0].n;
    for (let tries = 0; tries < 3; tries++) {
      await send();
      // Not again until the claim lapses, which the next check finds.
      expect(await claimed()).toBe(tries + 1);
      await send();
      expect(await claimed()).toBe(tries + 1);
      await owner.query(
        "UPDATE notification SET email_claimed_at = now() - interval '5 minutes' WHERE ticket_id = $1",
        [ticket],
      );
    }
    failing = false;

    expect(await send()).toEqual([]);
    expect(log.mock.calls.flat().join(" ")).toContain("ECONNECTION");
    expect(log.mock.calls.flat().join(" ")).not.toContain("@example.com");
    log.mockRestore();
  });

  it("are sent once by two checks at the same time", async () => {
    const ticket = await open("Twice");
    await age(ticket);
    const all: Email[] = [];
    const sender = { send: async (email: Email) => void all.push(email) };

    await Promise.all([sendNotificationEmails(sender), sendNotificationEmails(sender)]);

    expect(all.filter(ours)).toHaveLength(2);
  });
});

describe("GET /api/cron/notify", () => {
  it("refuses anyone without the secret", async () => {
    vi.stubEnv("CRON_SECRET", "the-scheduler's-secret");
    for (const authorization of [undefined, "Bearer wrong"]) {
      const response = await GET(
        new Request("http://localhost:3000/api/cron/notify", { headers: authorization ? { authorization } : {} }),
      );
      expect(response.status).toBe(401);
    }
    vi.unstubAllEnvs();
  });
});
