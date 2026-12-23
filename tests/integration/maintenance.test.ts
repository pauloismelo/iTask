import "dotenv/config";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/cron/maintenance/route";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
const secret = "a-secret-for-this-test";
const call = (authorization?: string) =>
  GET(new Request("http://localhost:3000/api/cron/maintenance", { headers: authorization ? { authorization } : {} }));
const runs = async () =>
  (await owner.query("SELECT count(*)::int AS n FROM audit_event WHERE action = 'system.maintenance_ran'")).rows[0].n;

beforeAll(async () => {
  vi.stubEnv("CRON_SECRET", secret);
  await owner.connect();
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await owner.end();
});

describe("GET /api/cron/maintenance", () => {
  it.each([undefined, "", "Bearer wrong", secret, `bearer ${secret}`, `Bearer ${secret} `.repeat(2)])(
    "answers 401 to %j",
    async (authorization) => {
      expect((await call(authorization)).status).toBe(401);
    },
  );

  it("answers 401 to everyone when no secret is configured", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", undefined);
    expect((await call("Bearer undefined")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", secret);
  });

  it("runs, records it, and is harmless to run again", async () => {
    const before = await runs();

    for (let i = 0; i < 2; i++) {
      const response = await call(`Bearer ${secret}`);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ ok: true });
    }

    expect(await runs()).toBeGreaterThanOrEqual(before + 2);
    const { rows } = await owner.query(
      `SELECT count(*)::int AS n FROM pg_tables
       WHERE schemaname = 'partitions' AND tablename ~ '^(audit|activity)_event_[0-9]{4}_[0-9]{2}$'`,
    );
    expect(rows[0].n).toBeGreaterThanOrEqual(8);
  });
});
