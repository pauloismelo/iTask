import "dotenv/config";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Its own database: these tests need exactly two or three Administrators, and other files create many.
const database = `itask_admins_${randomUUID().slice(0, 8)}`;
const inDatabase = (url: string) => Object.assign(new URL(url), { pathname: `/${database}` }).toString();
const server = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const owner = new Client({ connectionString: inDatabase(process.env.MIGRATION_DATABASE_URL!) });

let db: typeof import("@/server/db");
let people: typeof import("@/server/people/service");

beforeAll(async () => {
  await server.connect();
  await server.query(`CREATE DATABASE ${database}`);
  await owner.connect();
  const migrations = "prisma/migrations";
  for (const name of readdirSync(migrations).sort()) {
    if (statSync(join(migrations, name)).isDirectory()) {
      await owner.query(readFileSync(join(migrations, name, "migration.sql"), "utf8"));
    }
  }
  await owner.query("INSERT INTO workspace (id, name, time_zone) VALUES ('w', 'w', 'UTC')");

  vi.stubEnv("DATABASE_URL", inDatabase(process.env.DATABASE_URL!));
  vi.stubEnv("AUTH_DATABASE_URL", inDatabase(process.env.AUTH_DATABASE_URL!));
  db = await import("@/server/db");
  people = await import("@/server/people/service");
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.authDb.$disconnect();
  await owner.end();
  await server.query(`DROP DATABASE ${database} WITH (FORCE)`);
  await server.end();
});

async function administrators(...ids: string[]) {
  await owner.query('DELETE FROM workspace_member; DELETE FROM "user"');
  for (const id of ids) {
    await owner.query(`INSERT INTO "user" (id, name, email, role) VALUES ($1, $1, $1 || '@example.com', 'ADMIN')`, [
      id,
    ]);
  }
}
const actor = (id: string) => ({ id, meta: {} });
const demote = (by: string, target: string) =>
  people.updatePerson(actor(by), target, { role: "USER", workspaceIds: ["w"] });
const deactivate = (by: string, target: string) => people.deactivatePerson(actor(by), target);
const activeAdministrators = async () =>
  (await owner.query(`SELECT id FROM "user" WHERE role = 'ADMIN' AND deactivated_at IS NULL`)).rows.length;

describe("the last two Administrators removing each other at the same moment", () => {
  // Repeated: a missing lock only shows when the two transactions overlap.
  it.each([
    ["demoting", demote, demote],
    ["deactivating", deactivate, deactivate],
    ["demoting and deactivating", demote, deactivate],
  ])("leaves one when %s", async (_, one, other) => {
    for (let round = 0; round < 10; round++) {
      await administrators("first", "second");

      const results = await Promise.allSettled([one("first", "second"), other("second", "first")]);

      // Whoever goes second finds they are no longer an Administrator.
      expect(results.filter((r) => r.status === "fulfilled" && r.value.ok)).toHaveLength(1);
      expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "FORBIDDEN" } });
      expect(await activeAdministrators()).toBe(1);
    }
  });
});
