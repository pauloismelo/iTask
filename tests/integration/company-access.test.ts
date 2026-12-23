import "dotenv/config";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { requirePageAdmin } from "@/server/actor";
import type { Actor } from "@/server/db";
import { getCompany, listMyCompanies } from "@/server/workspaces/service";

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/server/auth", () => ({
  auth: { api: { getSession: async () => (session.userId ? { user: { id: session.userId } } : null) } },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const run = randomUUID().slice(0, 8);
const id = (name: string) => `${name}-${run}`;
const actor = (name: string): Actor => ({ id: id(name), meta: {} });
const [mine, other, archived] = ["ca-mine", "ca-other", "ca-old"].map(id);

const denials = async (actorName: string) =>
  (
    await owner.query(
      "SELECT entity_type, entity_id, metadata FROM audit_event WHERE actor_id = $1 AND action = 'access.denied' ORDER BY occurred_at",
      [id(actorName)],
    )
  ).rows;

beforeAll(async () => {
  vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");
  await owner.connect();
  for (const [name, role] of [
    ["ca-admin", "ADMIN"],
    ["ca-user", "USER"],
    ["ca-tech", "TECHNICAL"],
    ["ca-alone", "USER"],
    ["ca-page-user", "USER"],
  ]) {
    await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $2, $3::"Role")`, [
      id(name),
      `${id(name)}@example.com`,
      role,
    ]);
  }
  for (const company of [mine, other]) {
    await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ($1, $1, 'UTC')", [company]);
  }
  await owner.query("INSERT INTO workspace (id, name, time_zone, archived_at) VALUES ($1, $1, 'UTC', now())", [
    archived,
  ]);
  for (const name of ["ca-user", "ca-tech"]) {
    for (const company of [mine, archived]) {
      await owner.query("INSERT INTO workspace_member (workspace_id, user_id) VALUES ($1, $2)", [company, id(name)]);
    }
  }
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await owner.end();
});

describe("listMyCompanies", () => {
  it.each(["ca-user", "ca-tech"])("shows %s only their active companies", async (name) => {
    expect(await listMyCompanies(actor(name))).toEqual([{ id: mine, name: mine, archived: false }]);
  });

  it("is empty for a person without companies", async () => {
    expect(await listMyCompanies(actor("ca-alone"))).toEqual([]);
  });

  it("shows Administrators every company, marking the archived ones", async () => {
    const companies = await listMyCompanies(actor("ca-admin"));

    expect(companies).toEqual(
      expect.arrayContaining([
        { id: mine, name: mine, archived: false },
        { id: other, name: other, archived: false },
        { id: archived, name: archived, archived: true },
      ]),
    );
  });
});

describe("getCompany", () => {
  it("returns a company the person can access, and records nothing", async () => {
    expect(await getCompany(actor("ca-tech"), mine)).toEqual({ id: mine, name: mine, archived: false });
    expect(await getCompany(actor("ca-admin"), archived)).toMatchObject({ archived: true });
    expect(await denials("ca-tech")).toEqual([]);
  });

  it("answers the same for another's, an archived and a missing company, and records each", async () => {
    const asked = [other, archived, id("invented")];

    for (const company of asked) {
      await expect(getCompany(actor("ca-user"), company)).rejects.toMatchObject({ code: "NOT_FOUND" });
    }

    expect(await denials("ca-user")).toEqual(
      asked.map((company) => ({
        entity_type: "workspace",
        entity_id: company,
        metadata: { reason: "not_found_or_forbidden" },
      })),
    );
  });
});

describe("requirePageAdmin", () => {
  it("lets an Administrator in", async () => {
    session.userId = id("ca-admin");

    expect(await requirePageAdmin()).toMatchObject({ role: "ADMIN" });
  });

  it("answers 403 to anyone else and records it", async () => {
    session.userId = id("ca-page-user");

    await expect(requirePageAdmin()).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;403" });
    expect(await denials("ca-page-user")).toHaveLength(1);
  });
});
