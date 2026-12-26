// Each person's own switch for notification emails.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type Actor, authDb, withActor } from "@/server/db";
import { getEmailSetting, setEmailSetting } from "@/server/notifications/settings";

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
const admin = actor("eml-admin");
const ana = actor("eml-ana");
const bia = actor("eml-bia");
const companies = [id("eml-a"), id("eml-b")];

const entries = async (who: Actor) =>
  (
    await owner.query(
      "SELECT action, workspace_id, before, after FROM audit_event WHERE actor_id = $1 ORDER BY workspace_id",
      [who.id],
    )
  ).rows;

beforeAll(async () => {
  await owner.connect();
  for (const [person, role] of [
    [admin, "ADMIN"],
    [ana, "USER"],
    [bia, "USER"],
  ] as const) {
    await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $1 || '@example.com', $2::"Role")`, [
      person.id,
      role,
    ]);
  }
  for (const ws of companies) {
    await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [ws]);
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [ws, ana.id]);
  }
});
afterAll(async () => {
  await owner.end();
  await authDb.$disconnect();
});

describe("the switch for notification emails", () => {
  it("is on at first, and each person turns their own off and on, audited for their companies", async () => {
    expect(await getEmailSetting(ana)).toBe(true);
    expect(await setEmailSetting(ana, { email: true })).toEqual({ ok: true, data: { email: true } });
    expect(await entries(ana)).toEqual([]);

    expect(await setEmailSetting(ana, { email: false })).toEqual({ ok: true, data: { email: false } });

    expect(await getEmailSetting(ana)).toBe(false);
    expect(await getEmailSetting(bia)).toBe(true);
    expect(await entries(ana)).toEqual(
      companies.map((workspace_id) => ({
        action: "user.email_notifications_changed",
        workspace_id,
        before: { email: true },
        after: { email: false },
      })),
    );

    await setEmailSetting(admin, { email: false });
    expect(await entries(admin)).toMatchObject([{ workspace_id: null }]);
  });

  it("refuses what is not a choice", async () => {
    for (const input of [{}, { email: "no" }, { email: false, userId: bia.id }]) {
      expect(await setEmailSetting(ana, input)).toEqual({ ok: false, code: "INVALID_INPUT" });
    }
  });

  it("is nobody else's to read or change, not even through the database", async () => {
    await setEmailSetting(ana, { email: false });
    for (const who of [bia, admin]) {
      expect(await withActor(who, (tx) => tx.notificationSettings.count({ where: { userId: ana.id } }))).toBe(0);
      const changed = await withActor(who, (tx) =>
        tx.notificationSettings.updateMany({ where: { userId: ana.id }, data: { email: true } }),
      );
      expect(changed.count).toBe(0);
    }
    await expect(
      withActor(admin, (tx) => tx.notificationSettings.createMany({ data: [{ userId: bia.id, email: false }] })),
    ).rejects.toThrow();
  });

  it("changes nothing when the audit entry fails", async () => {
    audit.fails = true;
    await expect(setEmailSetting(bia, { email: false })).rejects.toThrow("audit is down");
    audit.fails = false;
    expect(await getEmailSetting(bia)).toBe(true);
  });
});
