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

/** Shown to anyone on the landing page. None, or not an address, and the page offers no demo. */
export function contactEmail(source: Record<string, string | undefined> = process.env) {
  return z.email().safeParse(source.CONTACT_EMAIL).data;
}

/**
 * The help assistant is optional. This alone says whether it is on: a key and at least one model.
 */
export function assistantEnv(source: Record<string, string | undefined> = process.env) {
  const key = source.OPENROUTER_API_KEY?.trim();
  const models = (source.OPENROUTER_MODELS ?? "")
    .split(",")
    .map((model) => model.trim())
    .filter(Boolean);
  return key && models.length > 0 ? { key, models } : undefined;
}

const storageSchema = z.object({
  S3_ENDPOINT: z.url({ protocol: /^https?$/, error: "must be an http or https URL" }),
  S3_REGION: z.string().min(1).default("auto"),
  S3_BUCKET: z.string({ error: "is required" }).min(1, "is required"),
  S3_ACCESS_KEY_ID: z.string({ error: "is required" }).min(1, "is required"),
  S3_SECRET_ACCESS_KEY: z.string({ error: "is required" }).min(1, "is required"),
});

/** Apart from the rest: only what handles files needs storage to be configured. */
export function storageEnv(source: Record<string, string | undefined> = process.env) {
  const result = storageSchema.safeParse(source);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => `  ${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`Invalid storage variables (see .env.example):\n${problems.join("\n")}`);
}
