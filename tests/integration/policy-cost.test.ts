import "dotenv/config";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
beforeAll(() => owner.connect());
afterAll(() => owner.end());

describe("read policies", () => {
  // A function given a column of the row runs once for every row read. A sub-select runs once per query.
  it("never ask about the person once per row", async () => {
    const { rows } = await owner.query<{ name: string; qual: string }>(
      `SELECT tablename || '.' || policyname AS name, qual FROM pg_policies
       WHERE 'itask_app' = ANY (roles) AND cmd IN ('SELECT', 'ALL')`,
    );
    expect(rows.length).toBeGreaterThan(10);
    const perRow = rows.filter(({ qual }) => {
      const outsideSubSelects = qual.replace(/\( SELECT app\.\w+\(\) AS \w+\)/g, "");
      return /app\.(is_admin|can_access_workspace|is_staff|board_is_live|shares_workspace_with)\(/.test(
        outsideSubSelects,
      );
    });
    expect(perRow.map((row) => row.name)).toEqual([]);
  });
});
