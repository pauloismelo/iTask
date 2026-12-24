import { fileURLToPath } from "node:url";
import "dotenv/config";
import { defineConfig } from "vitest/config";
import { TEST_BUCKET, testDatabaseUrl } from "./tests/test-database";

// Tests never touch the development database: they get one of their own (tests/global-setup.ts).
const env = Object.fromEntries(
  ["DATABASE_URL", "AUTH_DATABASE_URL", "MIGRATION_DATABASE_URL"].flatMap((name) => {
    const url = process.env[name];
    return url ? [[name, testDatabaseUrl(url)]] : [];
  }),
);

// Nor do they share a bucket with the development app.
if (process.env.S3_BUCKET) env.S3_BUCKET = TEST_BUCKET;

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/{unit,integration}/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    env,
    testTimeout: 20_000,
  },
});
