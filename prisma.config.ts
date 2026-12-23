// Copy to prisma.config.ts in the project root.
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // Owner role, direct connection. Never used by the running app.
  // Empty is allowed so `prisma generate` works where the owner URL is absent.
  datasource: { url: process.env.MIGRATION_DATABASE_URL ?? "" },
});
