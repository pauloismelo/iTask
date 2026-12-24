import { join } from "node:path";

export const BASE_URL = "http://localhost:3100";
export const MAILPIT_URL = "http://localhost:8025";
export const ADMIN_EMAIL = "admin@e2e.example.com";
/** Where the server script leaves the first Administrator's invitation. */
export const SEED_LINK_FILE = join(process.cwd(), "node_modules", ".cache", "itask-e2e-invite");
/** The database of a run, so a journey can read what was recorded. */
export const DATABASE = "itask_e2e";
export const BUCKET = "itask-e2e";
