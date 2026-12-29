// The staff is warned at 80% of a target and when it is missed, each once.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_TARGETS } from "@/lib/sla";
import { createBoard } from "@/server/boards/service";
import { type Actor, authDb } from "@/server/db";
import { listRecent } from "@/server/notifications/service";
import { sendSlaAlerts } from "@/server/sla/alerts";
import { saveSlaSettings } from "@/server/sla/settings";
import { createComment } from "@/server/tickets/comments";
import { createTicket } from "@/server/tickets/service";
import { assignTicket, updateTicket } from "@/server/tickets/work";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const id = (name: string) => `${name}-${run}`;
const actor = (name: string): Actor => ({ id: id(name), meta: {} });
const admin = actor("alr-admin");
const tina = actor("alr-tina");
const theo = actor("alr-theo");
const ana = actor("alr-ana");

const rows = async (sql: string, ...values: unknown[]) => (await owner.query(sql, values)).rows;

async function ok<T>(promise: Promise<{ ok: true; data: T } | { ok: false; code: string }>) {
  const result = await promise;
  if (!result.ok) throw new Error(result.code);
  return result.data;
}

// Around the clock, so the test does not depend on the day: first response in 10 hours, resolution in 100.
const settings = (enabled = true) => {
  const targets = structuredClone(DEFAULT_TARGETS);
  targets.MEDIUM = {
    response: { value: 10, unit: "HOURS" },
    resolution: { value: 100, unit: "HOURS" },
    aroundClock: true,
  };
  return { enabled, days: [1, 2, 3, 4, 5], start: "09:00", end: "18:00", targets };
};

let ws: string;
let boardId: string;
let status: (meaning: string) => string;

/** Moves a ticket's creation back. The database forbids it, so its triggers are off for this one change. */
async function opened(target: string, hours: number) {
  await owner.query("SET session_replication_role = replica");
  await rows("UPDATE ticket SET created_at = now() - make_interval(hours => $2) WHERE id = $1", target, hours);
  await owner.query("RESET session_replication_role");
}

/** A ticket opened this many hours ago, with what opening it told people set aside. */
async function ticket(hours: number) {
  const made = (await ok(createTicket(ana, boardId, { title: "Printer" }))).id;
  await opened(made, hours);
  await rows("DELETE FROM notification WHERE ticket_id = $1", made);
  return made;
}

/** The alerts about a ticket since the last look, as "name KIND clock". */
async function warned(target: string) {
  await sendSlaAlerts();
  const found = await rows(
    "DELETE FROM notification WHERE ticket_id = $1 AND kind::text LIKE 'SLA%' RETURNING user_id, kind, clock",
    target,
  );
  return found
    .filter((n) => (n.user_id as string).endsWith(`-${run}`))
    .map((n) => `${(n.user_id as string).slice(4, -(run.length + 1))} ${n.kind} ${n.clock}`)
    .sort();
}

beforeAll(async () => {
  await owner.connect();
  for (const [person, role] of [
    [admin, "ADMIN"],
    [tina, "TECHNICAL"],
    [theo, "TECHNICAL"],
    [ana, "USER"],
  ] as const) {
    await rows(
      `INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $1 || '@example.com', $2::"Role")`,
      person.id,
      role,
    );
  }
  ws = id("alr-company");
  await rows("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", ws);
  for (const person of [tina, theo, ana]) {
    await rows("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", ws, person.id);
  }
  await ok(saveSlaSettings(admin, ws, settings()));
  boardId = (await ok(createBoard(admin, ws, { name: "Support", folderId: null }))).id;
  const statuses = await rows("SELECT id, meaning FROM board_status WHERE board_id = $1", boardId);
  status = (meaning) => statuses.find((s) => s.meaning === meaning)!.id as string;
});
afterAll(async () => {
  await owner.end();
  await authDb.$disconnect();
});

describe("SLA alerts", () => {
  it("tell the whole staff of a ticket without assignee, once at 80% and once when missed", async () => {
    const t = await ticket(7);
    expect(await warned(t)).toEqual([]);

    await opened(t, 9);
    expect(await warned(t)).toEqual(["admin SLA_RISK response", "theo SLA_RISK response", "tina SLA_RISK response"]);
    expect(await warned(t)).toEqual([]);

    await opened(t, 11);
    expect(await warned(t)).toEqual([
      "admin SLA_BREACH response",
      "theo SLA_BREACH response",
      "tina SLA_BREACH response",
    ]);
    expect(await warned(t)).toEqual([]);
  });

  it("tell the assignee at 80%, and the Administrators too when missed", async () => {
    const t = await ticket(85);
    await ok(assignTicket(admin, t, theo.id));
    await ok(createComment(tina, t, { body: "On it", internal: false, mentions: [], files: [] }));
    await rows("DELETE FROM notification WHERE ticket_id = $1", t);

    expect(await warned(t)).toEqual(["theo SLA_RISK resolution"]);

    await opened(t, 101);
    expect(await warned(t)).toEqual(["admin SLA_BREACH resolution", "theo SLA_BREACH resolution"]);
  });

  it("send only the breach for a clock already missed when first seen, and each clock for itself", async () => {
    const t = await ticket(200);
    await ok(assignTicket(admin, t, theo.id));
    await rows("DELETE FROM notification WHERE ticket_id = $1", t);

    expect(await warned(t)).toEqual([
      "admin SLA_BREACH resolution",
      "admin SLA_BREACH response",
      "theo SLA_BREACH resolution",
      "theo SLA_BREACH response",
    ]);
    expect(await warned(t)).toEqual([]);
  });

  it("say nothing of a clock that is paused or stopped, or while SLA is off", async () => {
    const paused = await ticket(200);
    await ok(updateTicket(tina, paused, { statusId: status("WAITING") }));
    const stopped = await ticket(200);
    await ok(updateTicket(tina, stopped, { statusId: status("RESOLVED") }));

    expect(await warned(paused)).toEqual([]);
    expect(await warned(stopped)).toEqual([]);

    // A check warns of everything that is due, so SLA is off before this ticket is first looked at.
    await ok(saveSlaSettings(admin, ws, settings(false)));
    const off = await ticket(0);
    await ok(saveSlaSettings(admin, ws, settings()));
    const earlier = await ticket(200);
    await ok(saveSlaSettings(admin, ws, settings(false)));
    expect(await warned(earlier)).toEqual([]);
    expect(await warned(off)).toEqual([]);
    await ok(saveSlaSettings(admin, ws, settings()));
  });

  /** As the migration that turns the schedule on leaves a ticket that existed then. */
  const scheduleStarted = (target: string, hoursAgo: number) =>
    rows(
      "UPDATE ticket_sla SET alerts_since = now() - make_interval(hours => $2) WHERE ticket_id = $1",
      target,
      hoursAgo,
    );

  it("say nothing of what was already missed or at risk when the schedule started", async () => {
    const missed = await ticket(200);
    await scheduleStarted(missed, 0);
    expect(await warned(missed)).toEqual([]);
    expect(await warned(missed)).toEqual([]);

    const atRisk = await ticket(9);
    await scheduleStarted(atRisk, 0);
    expect(await warned(atRisk)).toEqual([]);
    // Missed afterwards: that is news.
    await opened(atRisk, 11);
    await scheduleStarted(atRisk, 2);
    expect(await warned(atRisk)).toEqual([
      "admin SLA_BREACH response",
      "theo SLA_BREACH response",
      "tina SLA_BREACH response",
    ]);
  });

  it("warn of what became due after the schedule started", async () => {
    const t = await ticket(9);
    await scheduleStarted(t, 5);
    expect(await warned(t)).toEqual(["admin SLA_RISK response", "theo SLA_RISK response", "tina SLA_RISK response"]);
  });

  it("stay silent about a ticket that was paused when the schedule started, once it is resumed", async () => {
    const t = await ticket(200);
    await ok(updateTicket(tina, t, { statusId: status("WAITING") }));
    await scheduleStarted(t, 0);
    expect(await warned(t)).toEqual([]);

    await ok(updateTicket(tina, t, { statusId: status("IN_PROGRESS") }));
    expect(await warned(t)).toEqual([]);
  });

  it("raise one alert from two checks at once", async () => {
    const t = await ticket(9);

    await Promise.all([sendSlaAlerts(), sendSlaAlerts()]);

    expect(await rows("SELECT 1 FROM notification WHERE ticket_id = $1 AND user_id = $2", t, tina.id)).toHaveLength(1);
  });

  it("show in the bell, with the clock and nobody who did it", async () => {
    const t = await ticket(11);
    await sendSlaAlerts();

    // Alerts of other tickets of this file may have been raised by the same check.
    const latest = (await listRecent(tina, 20)).find((n) => n.href.endsWith(t));
    expect(latest).toMatchObject({ kind: "SLA_BREACH", clock: "response", actor: null });
    expect((await listRecent(ana, 20)).filter((n) => n.clock)).toEqual([]);
  });
});
