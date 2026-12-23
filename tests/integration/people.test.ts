import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type Actor, authDb, withActor } from "@/server/db";
import { deactivatePerson, listPeople, reactivatePerson, updatePerson } from "@/server/people/service";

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
const admin = actor("pe-admin");
const [a, b, c, archived] = ["pe-a", "pe-b", "pe-c", "pe-old"].map(id);

const rows = async (sql: string, ...values: unknown[]) => (await owner.query(sql, values)).rows;
const person = async (name: string) => (await rows('SELECT * FROM "user" WHERE id = $1', id(name)))[0];
const companiesOf = async (name: string) =>
  (await rows("SELECT workspace_id FROM workspace_member WHERE user_id = $1 ORDER BY 1", id(name))).map(
    (r) => r.workspace_id,
  );
const sessions = (name: string) => authDb.session.count({ where: { userId: id(name) } });
const entries = (name: string) =>
  rows(
    `SELECT action, workspace_id, before, after FROM audit_event
     WHERE entity_type = 'user' AND entity_id = $1 ORDER BY action, workspace_id NULLS FIRST`,
    id(name),
  );

async function addPerson(name: string, role = "USER", companies: string[] = [a]) {
  await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $2, $3::"Role")`, [
    id(name),
    `${id(name)}@example.com`,
    role,
  ]);
  for (const company of companies) {
    await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [company, id(name)]);
  }
  await authDb.session.create({
    data: { userId: id(name), token: randomUUID(), expiresAt: new Date(Date.now() + 3_600_000) },
  });
}

beforeAll(async () => {
  await owner.connect();
  for (const company of [a, b, c]) {
    await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [company]);
  }
  await owner.query("INSERT INTO workspace (id, name, time_zone, archived_at) VALUES ($1, $1, 'UTC', now())", [
    archived,
  ]);
  await addPerson("pe-admin", "ADMIN", []);
});
afterAll(async () => {
  await owner.end();
  await authDb.$disconnect();
});

describe("changing access", () => {
  it("adds and removes companies, with one entry each, and takes effect at once", async () => {
    await addPerson("access", "USER", [a, b]);

    expect(await updatePerson(admin, id("access"), { role: "USER", workspaceIds: [b, c] })).toMatchObject({ ok: true });

    expect(await companiesOf("access")).toEqual([b, c]);
    expect(await entries("access")).toMatchObject([
      { action: "member.added", workspace_id: c, after: { name: id("access") } },
      { action: "member.removed", workspace_id: a, before: { name: id("access") } },
    ]);
    const visible = await withActor(actor("access"), (tx) => tx.workspace.findMany());
    expect(visible.map((w) => w.id).sort()).toEqual([b, c]);
    expect(await sessions("access")).toBe(1);
  });

  it("keeps access to archived companies, which the screen does not offer", async () => {
    await addPerson("keeps", "USER", [a, archived]);

    await updatePerson(admin, id("keeps"), { role: "USER", workspaceIds: [b] });

    expect(await companiesOf("keeps")).toEqual([b, archived].sort());
  });

  it("records nothing when nothing changes", async () => {
    await addPerson("same");

    await updatePerson(admin, id("same"), { role: "USER", workspaceIds: [a] });

    expect(await entries("same")).toEqual([]);
    expect(await sessions("same")).toBe(1);
  });

  it.each([
    ["no company", { role: "USER", workspaceIds: [] }, "WORKSPACE_REQUIRED"],
    ["a Technical without a company", { role: "TECHNICAL", workspaceIds: [] }, "WORKSPACE_REQUIRED"],
    ["an unknown company", { role: "USER", workspaceIds: ["nope"] }, "INVALID_INPUT"],
    ["an archived company", { role: "USER", workspaceIds: [archived] }, "INVALID_INPUT"],
    ["an unknown role", { role: "OWNER", workspaceIds: [a] }, "INVALID_INPUT"],
  ])("refuses %s", async (label, input, code) => {
    const name = `refused-${label.replaceAll(" ", "-")}`;
    await addPerson(name);

    expect(await updatePerson(admin, id(name), input)).toEqual({ ok: false, code });
    expect(await companiesOf(name)).toEqual([a]);
  });
});

describe("changing the role", () => {
  it("records it per company and ends the sessions", async () => {
    await addPerson("promote", "USER", [a, b]);

    await updatePerson(admin, id("promote"), { role: "TECHNICAL", workspaceIds: [a, b] });

    expect((await person("promote")).role).toBe("TECHNICAL");
    expect(await sessions("promote")).toBe(0);
    expect(await entries("promote")).toMatchObject([
      { action: "user.role_changed", workspace_id: a, before: { role: "USER" }, after: { role: "TECHNICAL" } },
      { action: "user.role_changed", workspace_id: b },
    ]);
  });

  it("leaves memberships in place for a new Administrator, to apply again later", async () => {
    await addPerson("to-admin", "USER", [a]);

    await updatePerson(admin, id("to-admin"), { role: "ADMIN", workspaceIds: [] });

    expect(await companiesOf("to-admin")).toEqual([a]);
    expect(await sessions("to-admin")).toBe(0);
    expect(await entries("to-admin")).toMatchObject([{ action: "user.role_changed", workspace_id: a }]);
  });

  it("needs a company when an Administrator stops being one", async () => {
    await addPerson("demote", "ADMIN", []);

    expect(await updatePerson(admin, id("demote"), { role: "USER", workspaceIds: [] })).toEqual({
      ok: false,
      code: "WORKSPACE_REQUIRED",
    });
    expect(await updatePerson(admin, id("demote"), { role: "USER", workspaceIds: [c] })).toMatchObject({ ok: true });
    expect(await companiesOf("demote")).toEqual([c]);
  });

  it("changes nothing when the audit entry fails", async () => {
    await addPerson("no-audit");
    audit.fails = true;
    await expect(updatePerson(admin, id("no-audit"), { role: "TECHNICAL", workspaceIds: [b] })).rejects.toThrow();
    await expect(deactivatePerson(admin, id("no-audit"))).rejects.toThrow("audit is down");
    audit.fails = false;

    expect(await person("no-audit")).toMatchObject({ role: "USER", deactivated_at: null });
    expect(await companiesOf("no-audit")).toEqual([a]);
    expect(await sessions("no-audit")).toBe(1);
  });
});

describe("deactivating and reactivating", () => {
  it("ends the sessions, hides everything, and brings it back", async () => {
    await addPerson("leaver", "USER", [a, b]);

    await deactivatePerson(admin, id("leaver"));
    await deactivatePerson(admin, id("leaver"));

    expect((await person("leaver")).deactivated_at).not.toBeNull();
    expect(await sessions("leaver")).toBe(0);
    expect(await withActor(actor("leaver"), (tx) => tx.workspace.findMany())).toEqual([]);

    await reactivatePerson(admin, id("leaver"));
    await reactivatePerson(admin, id("leaver"));

    expect((await person("leaver")).deactivated_at).toBeNull();
    expect((await entries("leaver")).map((e) => [e.action, e.workspace_id])).toEqual([
      ["user.deactivated", a],
      ["user.deactivated", b],
      ["user.reactivated", a],
      ["user.reactivated", b],
    ]);
  });
});

describe("guard rails", () => {
  it("does not let Administrators change their own role or deactivate themselves", async () => {
    expect(await updatePerson(admin, admin.id, { role: "USER", workspaceIds: [a] })).toEqual({
      ok: false,
      code: "OWN_ACCOUNT",
    });
    expect(await deactivatePerson(admin, admin.id)).toEqual({ ok: false, code: "OWN_ACCOUNT" });
    expect(await person("pe-admin")).toMatchObject({ role: "ADMIN", deactivated_at: null });
  });

  it("records an unknown person as not found", async () => {
    await expect(deactivatePerson(admin, id("missing"))).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await entries("missing")).toMatchObject([{ action: "access.denied" }]);
  });

  it.each(["USER", "TECHNICAL"])("refuses a %s on every operation and records it", async (role) => {
    const name = `outsider-${role}`;
    await addPerson(name, role);
    await addPerson(`target-${role}`);
    const me = actor(name);
    const target = id(`target-${role}`);
    const attempts = [
      () => listPeople(me),
      () => updatePerson(me, target, { role: "ADMIN", workspaceIds: [] }),
      () => updatePerson(me, me.id, { role: "ADMIN", workspaceIds: [] }),
      () => deactivatePerson(me, target),
      () => reactivatePerson(me, target),
    ];

    for (const attempt of attempts) await expect(attempt()).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect((await person(name)).role).toBe(role);
    expect(await person(`target-${role}`)).toMatchObject({ role: "USER", deactivated_at: null });
    const denied = await rows("SELECT 1 FROM audit_event WHERE actor_id = $1 AND action = 'access.denied'", me.id);
    expect(denied).toHaveLength(attempts.length);
  });
});

describe("listing", () => {
  it("shows each person with their companies, and no sign-in data", async () => {
    await addPerson("listed", "USER", [a, archived]);

    const { people, companies } = await listPeople(admin);

    expect(people.find((p) => p.id === id("listed"))).toEqual({
      id: id("listed"),
      name: id("listed"),
      email: `${id("listed")}@example.com`,
      role: "USER",
      deactivated: false,
      companyIds: expect.arrayContaining([a, archived]),
      companyNames: [a, archived].sort(),
    });
    expect(companies.map((w) => w.id)).not.toContain(archived);
  });
});
