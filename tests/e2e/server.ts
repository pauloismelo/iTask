// Started by Playwright: a new local database, the first invitation, then the built app.
import "dotenv/config";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { Client } from "pg";
import { assertLocalDatabase } from "../../scripts/local-database";
import { createLocalBucket } from "../../scripts/local-storage";
import { ADMIN_EMAIL, BASE_URL, BUCKET, DATABASE, SEED_LINK_FILE } from "./settings";

function inDatabase(url: string | undefined) {
  const result = new URL(assertLocalDatabase(url));
  result.pathname = `/${DATABASE}`;
  return result.toString();
}

async function main() {
  const env = {
    ...process.env,
    DATABASE_URL: inDatabase(process.env.DATABASE_URL),
    AUTH_DATABASE_URL: inDatabase(process.env.AUTH_DATABASE_URL),
    MIGRATION_DATABASE_URL: inDatabase(process.env.MIGRATION_DATABASE_URL),
    BETTER_AUTH_URL: BASE_URL,
    FIRST_ADMIN_EMAIL: ADMIN_EMAIL,
    S3_BUCKET: BUCKET,
    CONTACT_EMAIL: "demo@e2e.example.com",
    // The chat button shows, and a journey answers in the browser's place. The key is not a real one:
    // a developer's own must not be used here.
    OPENROUTER_API_KEY: "e2e",
    OPENROUTER_MODELS: "e2e/none",
  };
  await createLocalBucket(BUCKET);

  const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  await owner.query(`DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`);
  await owner.query(`CREATE DATABASE ${DATABASE}`);
  await owner.end();

  execFileSync("pnpm", ["prisma", "migrate", "deploy"], { env, stdio: "inherit" });
  const seeded = execFileSync("pnpm", ["prisma", "db", "seed"], { env, encoding: "utf8" });
  const link = seeded.match(/http\S+\/invite\/\S+/)?.[0];
  if (!link) throw new Error("The seed printed no invitation link.");
  mkdirSync(dirname(SEED_LINK_FILE), { recursive: true });
  writeFileSync(SEED_LINK_FILE, link);

  spawn("pnpm", ["exec", "next", "start", "--port", new URL(BASE_URL).port], { env, stdio: "inherit" }).on(
    "exit",
    (code) => process.exit(code ?? 1),
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
