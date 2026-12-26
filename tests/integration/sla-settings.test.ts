// A company's SLA settings: Administrators change them, the staff reads them, Users see nothing.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_TARGETS } from "@/lib/sla";
import { type Actor, authDb, withActor } from "@/server/db";
import { addHoliday, getSlaSettings, removeHoliday, saveSlaSettings } from "@/server/sla/settings";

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
const actor = (name: string): Actor => ({ id: id(name), meta: {} });
const admin = actor("sla-admin");
const tina = actor("sla-tina"); // Technical of the company
const boris = actor("sla-boris"); // Technical of another
const ana = actor("sla-ana"); // User of the company

const rows = async (sql: string, ...values: unknown[]) => (await owner.query(sql, values)).rows;
const entries = (ws: string) => rows("SELECT * FROM audit_event WHERE workspace_id = $1 ORDER BY occurred_at, id", ws);

async function company(name: string, archived = false) {
  const ws = id(name);
  await owner.query("INSERT INTO workspace (id, name, time_zone, archived_at) VALUES ($1, $1, 'UTC', $2)", [
    ws,
    archived ? new Date() : null,
  ]);
  for (const person of [tina, ana]) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, person.id]);
  }
  return ws;
}

const input = () => ({
  enabled: true,
  days: [1, 2, 3, 4, 5],
  start: "09:00",
  end: "18:00",
  targets: structuredClone(DEFAULT_TARGETS),
});
const ok = { ok: true };

beforeAll(async () => {
  await owner.connect();
  for (const [person, role] of [
    [admin, "ADMIN"],
    [tina, "TECHNICAL"],
    [boris, "TECHNICAL"],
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

describe("a company's SLA settings", () => {
  it("start off, with the default hours and targets", async () => {
    const ws = await company("sla-new");

    expect(await getSlaSettings(admin, ws)).toMatchObject({
      enabled: false,
      days: [1, 2, 3, 4, 5],
      start: "09:00",
      end: "18:00",
      targets: DEFAULT_TARGETS,
      holidays: [],
    });
  });

  it("are saved by an Administrator, recording what changed", async () => {
    const ws = await company("sla-save");
    expect(await saveSlaSettings(admin, ws, input())).toMatchObject(ok);
    const next = input();
    next.end = "24:00";
    next.targets.CRITICAL.aroundClock = true;
    await saveSlaSettings(admin, ws, next);
    // Nothing differs: nothing is written.
    await saveSlaSettings(admin, ws, next);

    expect(await getSlaSettings(admin, ws)).toMatchObject({ enabled: true, end: "24:00", targets: next.targets });
    const written = await entries(ws);
    expect(written.map((e) => e.action)).toEqual(["sla.updated", "sla.updated"]);
    expect(written[1].before).toEqual({ end: "18:00", CRITICAL: DEFAULT_TARGETS.CRITICAL });
    expect(written[1].after).toEqual({ end: "24:00", CRITICAL: next.targets.CRITICAL });
  });

  it("refuse hours, days and targets that make no sense", async () => {
    const ws = await company("sla-invalid");
    const none = input();
    none.days = [];
    const backwards = { ...input(), start: "18:00", end: "09:00" };
    const zero = input();
    zero.targets.LOW.response.value = 0;

    for (const bad of [none, backwards, zero]) {
      expect(await saveSlaSettings(admin, ws, bad)).toEqual({ ok: false, code: "INVALID_INPUT" });
    }
    expect(await entries(ws)).toEqual([]);
  });

  it("keep holidays, one to a day", async () => {
    const ws = await company("sla-holidays");
    expect(await addHoliday(admin, ws, { day: "2026-12-25", name: "Christmas" })).toMatchObject(ok);
    expect(await addHoliday(admin, ws, { day: "2026-01-01", name: "New Year" })).toMatchObject(ok);
    expect(await addHoliday(admin, ws, { day: "2026-12-25", name: "Again" })).toEqual({
      ok: false,
      code: "HOLIDAY_TAKEN",
    });
    expect(await addHoliday(admin, ws, { day: "2026-02-30", name: "No such day" })).toEqual({
      ok: false,
      code: "INVALID_INPUT",
    });
    expect((await getSlaSettings(admin, ws)).holidays).toEqual([
      { day: "2026-01-01", name: "New Year" },
      { day: "2026-12-25", name: "Christmas" },
    ]);

    await removeHoliday(admin, ws, "2026-01-01");

    expect((await getSlaSettings(admin, ws)).holidays).toHaveLength(1);
    expect((await entries(ws)).map((e) => e.action)).toEqual([
      "sla.holiday_added",
      "sla.holiday_added",
      "sla.holiday_removed",
    ]);
  });

  it("are refused to everyone but Administrators", async () => {
    const ws = await company("sla-roles");
    for (const who of [tina, ana]) {
      for (const work of [
        () => getSlaSettings(who, ws),
        () => saveSlaSettings(who, ws, input()),
        () => addHoliday(who, ws, { day: "2026-12-25", name: "No" }),
        () => removeHoliday(who, ws, "2026-12-25"),
      ]) {
        await expect(work()).rejects.toMatchObject({ code: "FORBIDDEN" });
      }
    }
    await expect(getSlaSettings(admin, id("sla-nowhere"))).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await entries(ws)).toEqual([]);
  });

  it("are read by the company's staff alone, and written by none of them", async () => {
    const ws = await company("sla-rls");
    await saveSlaSettings(admin, ws, input());
    await addHoliday(admin, ws, { day: "2026-12-25", name: "Christmas" });
    const seen = (who: Actor) =>
      withActor(who, async (tx) => [
        await tx.slaSettings.count({ where: { workspaceId: ws } }),
        await tx.slaTarget.count({ where: { workspaceId: ws } }),
        await tx.slaHoliday.count({ where: { workspaceId: ws } }),
      ]);

    expect(await seen(tina)).toEqual([1, 4, 1]);
    expect(await seen(ana)).toEqual([0, 0, 0]);
    expect(await seen(boris)).toEqual([0, 0, 0]);
    expect(
      await withActor(tina, (tx) =>
        tx.slaSettings.updateMany({ where: { workspaceId: ws }, data: { enabled: false } }),
      ),
    ).toEqual({ count: 0 });
    await expect(
      withActor(tina, (tx) =>
        tx.slaHoliday.createMany({ data: [{ workspaceId: ws, day: new Date("2026-05-01"), name: "Mine" }] }),
      ),
    ).rejects.toThrow();
  });

  it("change nothing when the audit entry fails, or the company is archived", async () => {
    const ws = await company("sla-rollback");
    const archived = await company("sla-archived", true);
    await addHoliday(admin, ws, { day: "2026-12-25", name: "Christmas" });

    audit.fails = true;
    for (const work of [
      () => saveSlaSettings(admin, ws, input()),
      () => addHoliday(admin, ws, { day: "2026-05-01", name: "No" }),
      () => removeHoliday(admin, ws, "2026-12-25"),
    ]) {
      await expect(work()).rejects.toThrow("audit is down");
    }
    audit.fails = false;

    expect(await getSlaSettings(admin, ws)).toMatchObject({ enabled: false, holidays: [{ name: "Christmas" }] });
    expect(await saveSlaSettings(admin, archived, input())).toEqual({ ok: false, code: "ARCHIVED" });
    expect(await addHoliday(admin, archived, { day: "2026-05-01", name: "No" })).toEqual({
      ok: false,
      code: "ARCHIVED",
    });
  });
});
