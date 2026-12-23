// Prints the invitation link for the first Administrator: pnpm db:seed
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { inviteFirstAdmin } from "./first-admin";

async function main() {
  const { MIGRATION_DATABASE_URL: url, FIRST_ADMIN_EMAIL: email, BETTER_AUTH_URL: baseUrl } = process.env;
  if (!url || !email || !baseUrl) {
    throw new Error("Set MIGRATION_DATABASE_URL, FIRST_ADMIN_EMAIL and BETTER_AUTH_URL (see .env.example).");
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const link = await prisma.$transaction((tx) => inviteFirstAdmin(tx, { email, baseUrl }));
    console.log(`Open this link once to create the Administrator account. It expires in 7 days:\n\n${link}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
