// Gives the two runtime roles their local passwords. Production passwords are set by hand (docs/06-setup.md).
import "dotenv/config";
import { readFileSync } from "node:fs";
import { Client, escapeIdentifier, escapeLiteral } from "pg";
import { assertLocalDatabase, localRolePasswords } from "./local-database";

async function main() {
  const connectionString = assertLocalDatabase(process.env.MIGRATION_DATABASE_URL);
  const passwords = localRolePasswords(readFileSync(".env.example", "utf8"));

  const client = new Client({ connectionString });
  await client.connect();
  try {
    for (const [role, password] of Object.entries(passwords)) {
      await client.query(`ALTER ROLE ${escapeIdentifier(role)} LOGIN PASSWORD ${escapeLiteral(password)}`);
    }
  } finally {
    await client.end();
  }
  console.log(`Local passwords set for ${Object.keys(passwords).join(" and ")}.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
