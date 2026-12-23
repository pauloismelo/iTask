// A new database for every run, built from the migrations. Tests leave rows behind, and a shared
// database that only grows eventually makes them time out.
import { execFileSync } from "node:child_process";
import { Client } from "pg";
import { assertLocalDatabase } from "../scripts/local-database";
import { TEST_DATABASE, testDatabaseUrl } from "./test-database";

export default async function setup() {
  const server = assertLocalDatabase(process.env.MIGRATION_DATABASE_URL);
  const client = new Client({ connectionString: server });
  await client.connect();
  await client.query(`DROP DATABASE IF EXISTS ${TEST_DATABASE} WITH (FORCE)`);
  await client.query(`CREATE DATABASE ${TEST_DATABASE}`);
  await client.end();

  execFileSync("pnpm", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, MIGRATION_DATABASE_URL: testDatabaseUrl(server) },
    stdio: ["ignore", "ignore", "inherit"],
  });
}
