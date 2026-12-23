import { parse } from "dotenv";
import { Client } from "pg";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

// Asks pg which host it would connect to, so a `?host=` override or PGHOST cannot slip through.
export function assertLocalDatabase(connectionString: string | undefined): string {
  if (!connectionString) throw new Error("MIGRATION_DATABASE_URL is not set (see .env.example).");

  const { host } = new Client({ connectionString });
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(`Refusing to set local passwords on "${host}": this script runs only on this machine.`);
  }
  return connectionString;
}

export function localRolePasswords(example: string) {
  const variables = parse(example);
  return {
    itask_app: new URL(variables.DATABASE_URL).password,
    itask_auth: new URL(variables.AUTH_DATABASE_URL).password,
  };
}
