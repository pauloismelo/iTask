// The clocks of a ticket follow what happens to it, whoever does it, and Users never see them.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_TARGETS, type TicketSla } from "@/lib/sla";
import { createBoard } from "@/server/boards/service";
import { type Actor, authDb, withActor } from "@/server/db";
import { saveSlaSettings } from "@/server/sla/settings";
import { createComment } from "@/server/tickets/comments";
import { createTicket, getTicket, listTickets } from "@/server/tickets/service";
import { createSubitem } from "@/server/tickets/subitems";
import { updateTicket } from "@/server/tickets/work";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const id = (name: string) => `${name}-${run}`;
const actor = (name: string): Actor => ({ id: id(name), meta: {} });
const admin = actor("clk-admin");
const tina = actor("clk-tina");
const ana = actor("clk-ana");

const rows = async (sql: string, ...values: unknown[]) => (await owner.query(sql, values)).rows;

async function ok<T>(promise: Promise<{ ok: true; data: T } | { ok: false; code: string }>) {
  const result = await promise;
  if (!result.ok) throw new Error(result.code);
  return result.data;
}

const settings = (enabled: boolean) => ({
  enabled,
  days: [1, 2, 3, 4, 5],
  start: "09:00",
  end: "18:00",
  targets: structuredClone(DEFAULT_TARGETS),
});

async function company(name: string, enabled = true) {
  const ws = id(name);
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'America/New_York')", [ws]);
  for (const person of [tina, ana]) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, person.id]);
  }
  await ok(saveSlaSettings(admin, ws, settings(enabled)));
  const boardId = (await ok(createBoard(admin, ws, { name: "Support", folderId: null }))).id;
  const statuses = await rows("SELECT id, meaning FROM board_status WHERE board_id = $1", boardId);
  const status = (meaning: string) => statuses.find((s) => s.meaning === meaning)!.id as string;
  const open = async (who = ana) => (await ok(createTicket(who, boardId, { title: "Printer" }))).id;
  const move = (ticket: string, meaning: string) => ok(updateTicket(tina, ticket, { statusId: status(meaning) }));
  const sla = async (ticket: string) => (await getTicket(tina, ticket)).sla;
  const pauses = async (ticket: string) =>
    (await rows("SELECT reason, to_at FROM sla_pause WHERE ticket_id = $1 ORDER BY from_at, id", ticket)).map(
      (p) => `${p.reason}${p.to_at ? "" : " open"}`,
    );
  return { ws, boardId, status, open, move, sla, pauses };
}

const comment = (who: Actor, ticket: string, internal = false) =>
  ok(createComment(who, ticket, { body: "Hello", internal, mentions: [], files: [] }));
const stopped = (sla: TicketSla | undefined) => [
  sla?.response.stoppedAt !== undefined,
  sla?.resolution.stoppedAt !== undefined,
];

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
});
afterAll(async () => {
  await owner.end();
  await authDb.$disconnect();
});

describe("a ticket's clocks", () => {
  it("start with a new ticket of a company with SLA, with the rule of its priority", async () => {
    const c = await company("clk-start");
    const ticket = await c.open();

    const sla = (await c.sla(ticket))!;

    expect(stopped(sla)).toEqual([false, false]);
    expect(sla.pauses).toEqual([]);
    expect(sla.response.rule).toMatchObject({
      timeZone: "America/New_York",
      aroundClock: false,
      target: { value: 8, unit: "HOURS" },
      hours: { days: [1, 2, 3, 4, 5], start: 540, end: 1080, holidays: [] },
    });
    expect(sla.resolution.rule.target).toEqual({ value: 3, unit: "DAYS" });
  });

  it("are not there for subitems, nor with SLA off, nor for what was open before it", async () => {
    const off = await company("clk-off", false);
    const earlier = await off.open();
    expect(await off.sla(earlier)).toBeUndefined();

    await ok(saveSlaSettings(admin, off.ws, settings(true)));
    const later = await off.open();
    const sub = (await ok(createSubitem(tina, later, { title: "Cable" }))).id;

    expect(await off.sla(earlier)).toBeUndefined();
    expect(await rows("SELECT ticket_id FROM ticket_sla WHERE workspace_id = $1", off.ws)).toEqual([
      { ticket_id: later },
    ]);
    expect((await listTickets(tina, off.ws, off.boardId)).groups[0].tickets.map((t) => Boolean(t.sla))).toEqual([
      false,
      true,
    ]);
    expect(sub).toBeTruthy();
    expect((await listTickets(tina, off.ws, off.boardId)).hasSla).toBe(true);
    expect((await listTickets(ana, off.ws, off.boardId)).hasSla).toBe(false);
    // Turned off, they are hidden.
    await ok(saveSlaSettings(admin, off.ws, settings(false)));
    expect(await off.sla(later)).toBeUndefined();
  });

  it("take the first public comment by the staff as the first response", async () => {
    const c = await company("clk-comment");
    const ticket = await c.open();

    await comment(ana, ticket);
    await comment(tina, ticket, true);
    expect(stopped(await c.sla(ticket))).toEqual([false, false]);
    await comment(tina, ticket);
    const first = (await c.sla(ticket))!.response.stoppedAt;
    await comment(admin, ticket);

    expect(stopped(await c.sla(ticket))).toEqual([true, false]);
    expect((await c.sla(ticket))!.response.stoppedAt).toBe(first);
  });

  it("pause while waiting, stop when resolved and go on when reopened", async () => {
    const c = await company("clk-status");
    const ticket = await c.open();

    await c.move(ticket, "WAITING");
    expect(await c.pauses(ticket)).toEqual(["WAITING open"]);
    // The requester's answer brings it back, which the database does by itself.
    await comment(ana, ticket);
    expect(await c.pauses(ticket)).toEqual(["WAITING"]);

    await c.move(ticket, "RESOLVED");
    const resolved = (await c.sla(ticket))!;
    // Resolved without a word, the first response ends there too.
    expect(stopped(resolved)).toEqual([true, true]);
    await c.move(ticket, "CLOSED");
    expect((await c.sla(ticket))!.resolution.stoppedAt).toBe(resolved.resolution.stoppedAt);
    expect(await c.pauses(ticket)).toEqual(["WAITING", "RESOLVED open"]);

    await c.move(ticket, "IN_PROGRESS");
    expect(stopped(await c.sla(ticket))).toEqual([true, false]);
    expect(await c.pauses(ticket)).toEqual(["WAITING", "RESOLVED"]);
  });

  it("follow a status that comes to mean something else", async () => {
    const c = await company("clk-meaning");
    const ticket = await c.open();

    await owner.query("UPDATE board_status SET meaning = 'WAITING' WHERE id = $1", [c.status("NEW")]);

    expect(await c.pauses(ticket)).toEqual(["WAITING open"]);
  });

  it("apply a new priority or new targets while running, and keep what stopped", async () => {
    const c = await company("clk-rules");
    const ticket = await c.open();
    await comment(tina, ticket);

    await ok(updateTicket(tina, ticket, { priority: "CRITICAL" }));
    const next = settings(true);
    next.targets.CRITICAL.resolution = { value: 2, unit: "HOURS" };
    await ok(saveSlaSettings(admin, c.ws, next));

    const sla = (await c.sla(ticket))!;
    expect(sla.response.rule.target).toEqual({ value: 8, unit: "HOURS" });
    expect(sla.resolution.rule.target).toEqual({ value: 2, unit: "HOURS" });
  });

  it("reach nobody but the staff, by any route, and are written by none", async () => {
    const c = await company("clk-user");
    const ticket = await c.open();
    await c.move(ticket, "WAITING");

    expect((await getTicket(ana, ticket)).sla).toBeUndefined();
    expect((await listTickets(ana, c.ws, c.boardId)).groups[0].tickets[0].sla).toBeUndefined();
    expect(await withActor(ana, async (tx) => [await tx.ticketSla.count(), await tx.slaPause.count()])).toEqual([0, 0]);
    for (const who of [tina, admin]) {
      await expect(
        withActor(who, (tx) => tx.ticketSla.updateMany({ where: { ticketId: ticket }, data: { resolvedAt: null } })),
      ).rejects.toThrow();
    }
  });
});
