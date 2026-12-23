import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type Actor, withActor } from "@/server/db";
import { createCompany, listCompanies, setCompanyArchived, updateCompany } from "@/server/workspaces/service";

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
const admin = actor("co-admin");
const zone = "America/Sao_Paulo";

const rows = async (sql: string, ...values: unknown[]) => (await owner.query(sql, values)).rows;
const stored = async (companyId: string) => (await rows("SELECT * FROM workspace WHERE id = $1", companyId))[0];
const named = (name: string) => rows("SELECT * FROM workspace WHERE lower(name) = lower($1)", name);
const entries = (companyId: string) =>
  rows("SELECT * FROM audit_event WHERE entity_id = $1 ORDER BY occurred_at, id", companyId);

async function company(name: string) {
  const result = await createCompany(admin, { name: id(name), timeZone: zone });
  if (!result.ok) throw new Error(result.code);
  return result.data.id;
}

beforeAll(async () => {
  await owner.connect();
  for (const [name, role] of [
    ["co-admin", "ADMIN"],
    ["co-user", "USER"],
    ["co-tech", "TECHNICAL"],
  ]) {
    await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $2, $3::"Role")`, [
      id(name),
      `${id(name)}@example.com`,
      role,
    ]);
  }
});
afterAll(() => owner.end());

describe("creating a company", () => {
  it("stores it and records it", async () => {
    const result = await createCompany(admin, { name: `  ${id("Acme")}  `, timeZone: "america/sao_paulo" });
    if (!result.ok) throw new Error(result.code);

    expect(await stored(result.data.id)).toMatchObject({ name: id("Acme"), time_zone: zone, archived_at: null });
    expect(await entries(result.data.id)).toMatchObject([
      {
        action: "workspace.created",
        actor_id: admin.id,
        workspace_id: result.data.id,
        before: null,
        after: { name: id("Acme"), timeZone: zone },
      },
    ]);
  });

  it.each([
    ["an empty name", { name: "   ", timeZone: zone }, "INVALID_NAME"],
    ["a name that is too long", { name: "x".repeat(101), timeZone: zone }, "INVALID_NAME"],
    ["an unknown time zone", { name: "Valid", timeZone: "Mars/Olympus" }, "INVALID_TIME_ZONE"],
  ])("refuses %s", async (_, input, code) => {
    expect(await createCompany(admin, input)).toEqual({ ok: false, code });
  });

  it("refuses a name already used, ignoring case", async () => {
    await company("Duplicate");

    expect(await createCompany(admin, { name: id("DUPLICATE"), timeZone: zone })).toEqual({
      ok: false,
      code: "NAME_TAKEN",
    });
    expect(await named(id("duplicate"))).toHaveLength(1);
  });

  it("keeps one company when the same name is created twice at the same moment", async () => {
    const results = await Promise.all(
      [id("Twin"), id("twin")].map((name) => createCompany(admin, { name, timeZone: zone })),
    );

    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({ ok: false, code: "NAME_TAKEN" });
    expect(await named(id("twin"))).toHaveLength(1);
  });

  it("creates nothing when the audit entry fails", async () => {
    audit.fails = true;
    await expect(createCompany(admin, { name: id("NoAudit"), timeZone: zone })).rejects.toThrow("audit is down");
    audit.fails = false;

    expect(await named(id("NoAudit"))).toEqual([]);
  });
});

describe("editing a company", () => {
  it("records only what changed, with the name", async () => {
    const companyId = await company("Edit");

    await updateCompany(admin, companyId, { name: id("Edit"), timeZone: "UTC" });
    await updateCompany(admin, companyId, { name: id("Edited"), timeZone: "UTC" });
    await updateCompany(admin, companyId, { name: id("Edited"), timeZone: "UTC" });

    expect((await entries(companyId)).slice(1)).toMatchObject([
      { action: "workspace.updated", before: { timeZone: zone }, after: { name: id("Edit"), timeZone: "UTC" } },
      { action: "workspace.updated", before: { name: id("Edit") }, after: { name: id("Edited") } },
    ]);
    expect((await entries(companyId))[1].before).toEqual({ timeZone: zone });
  });

  it("may change only the case of its own name, but not take another's", async () => {
    const companyId = await company("Own");
    await company("Other");

    expect(await updateCompany(admin, companyId, { name: id("OWN"), timeZone: zone })).toMatchObject({ ok: true });
    expect(await updateCompany(admin, companyId, { name: id("other"), timeZone: zone })).toEqual({
      ok: false,
      code: "NAME_TAKEN",
    });
    expect((await stored(companyId)).name).toBe(id("OWN"));
  });

  it("changes nothing when the audit entry fails", async () => {
    const companyId = await company("Keep");
    audit.fails = true;
    await expect(updateCompany(admin, companyId, { name: id("Changed"), timeZone: "UTC" })).rejects.toThrow();
    await expect(setCompanyArchived(admin, companyId, true)).rejects.toThrow();
    audit.fails = false;

    expect(await stored(companyId)).toMatchObject({ name: id("Keep"), time_zone: zone, archived_at: null });
  });
});

describe("archiving and restoring", () => {
  it("hides it from members, keeps its data, and brings it back", async () => {
    const companyId = await company("Archive");
    for (const name of ["co-user", "co-tech"]) {
      await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [companyId, id(name)]);
    }
    const seenBy = async (name: string) =>
      (await withActor(actor(name), (tx) => tx.workspace.findMany())).some((w) => w.id === companyId);

    await setCompanyArchived(admin, companyId, true);
    await setCompanyArchived(admin, companyId, true);

    expect(await seenBy("co-user")).toBe(false);
    expect(await seenBy("co-tech")).toBe(false);
    expect(await seenBy("co-admin")).toBe(true);
    expect(await rows("SELECT 1 FROM workspace_member WHERE workspace_id = $1", companyId)).toHaveLength(2);
    expect((await listCompanies(admin)).find((c) => c.id === companyId)).toMatchObject({ archived: true });

    await setCompanyArchived(admin, companyId, false);

    expect(await seenBy("co-user")).toBe(true);
    expect((await entries(companyId)).map((e) => e.action)).toEqual([
      "workspace.created",
      "workspace.archived",
      "workspace.restored",
    ]);
  });

  it("records an unknown company as not found", async () => {
    await expect(setCompanyArchived(admin, id("missing"), true)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateCompany(admin, id("missing"), { name: "x", timeZone: zone })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    expect((await entries(id("missing"))).map((e) => e.action)).toEqual(["access.denied", "access.denied"]);
  });
});

describe("only Administrators", () => {
  it.each(["co-user", "co-tech"])("refuses %s on every operation and records it", async (name) => {
    const companyId = await company(`Guarded-${name}`);
    const person = actor(name);
    const attempts = [
      () => listCompanies(person),
      () => createCompany(person, { name: id(`By-${name}`), timeZone: zone }),
      () => updateCompany(person, companyId, { name: id(`Taken-${name}`), timeZone: zone }),
      () => setCompanyArchived(person, companyId, true),
      () => setCompanyArchived(person, companyId, false),
    ];

    for (const attempt of attempts) await expect(attempt()).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect(await named(id(`By-${name}`))).toEqual([]);
    expect(await stored(companyId)).toMatchObject({ name: id(`Guarded-${name}`), archived_at: null });
    const denied = await rows("SELECT 1 FROM audit_event WHERE actor_id = $1 AND action = 'access.denied'", person.id);
    expect(denied).toHaveLength(attempts.length);
  });
});
