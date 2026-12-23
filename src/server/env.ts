// No "server-only" here: tests and scripts import this module.
import { z } from "zod";

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/, error: "must be a postgresql:// URL" });

const schema = z.object({
  DATABASE_URL: postgresUrl,
  AUTH_DATABASE_URL: postgresUrl,
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/, error: "must be an http or https URL" }),
  BETTER_AUTH_SECRET: z.string({ error: "is required" }).min(32, "must have at least 32 characters"),
  SMTP_URL: z.url({ protocol: /^smtps?$/, error: "must be an smtp:// or smtps:// URL" }),
  EMAIL_FROM: z.string({ error: "is required" }).min(1, "is required"),
  CRON_SECRET: z.string({ error: "is required" }).min(1, "is required"),
});

// Validates when called, not when imported, so the build works without these variables.
// The error names variables only: their values hold passwords and secrets.
export function serverEnv(source: Record<string, string | undefined> = process.env) {
  const result = schema.safeParse(source);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => `  ${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`Invalid environment variables (see .env.example):\n${problems.join("\n")}`);
}
