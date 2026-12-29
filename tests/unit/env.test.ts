import { contactEmail } from "@/server/env";
import { describe, expect, it, vi } from "vitest";
import { serverEnv } from "@/server/env";

const valid = {
  DATABASE_URL: "postgresql://itask_app:itask_app@localhost:5432/itask",
  AUTH_DATABASE_URL: "postgresql://itask_auth:itask_auth@localhost:5432/itask",
  BETTER_AUTH_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "a-test-secret-that-has-32-characters",
  SMTP_URL: "smtp://localhost:1025",
  EMAIL_FROM: "ITask <itask@example.com>",
  CRON_SECRET: "cron",
};

describe("serverEnv", () => {
  it("returns the validated variables", () => {
    expect(serverEnv(valid)).toEqual(valid);
  });

  it("names every missing variable", () => {
    expect(() => serverEnv({})).toThrowError(new RegExp(Object.keys(valid).join("[\\s\\S]*")));
  });

  it("names an invalid variable without printing its value", () => {
    const run = () =>
      serverEnv({ ...valid, DATABASE_URL: "mysql://user:hunter2@host/db", BETTER_AUTH_SECRET: "short" });

    expect(run).toThrowError(/DATABASE_URL[\s\S]*BETTER_AUTH_SECRET/);
    expect(run).not.toThrowError(/hunter2|short/);
  });

  it("can be imported without any variable set", async () => {
    vi.resetModules();
    vi.stubEnv("DATABASE_URL", undefined);
    vi.stubEnv("AUTH_DATABASE_URL", undefined);

    await expect(import("@/server/env")).resolves.toHaveProperty("serverEnv");

    vi.unstubAllEnvs();
  });
});

describe("contactEmail", () => {
  it("gives the address that receives demo requests", () => {
    expect(contactEmail({ CONTACT_EMAIL: "demo@example.com" })).toBe("demo@example.com");
  });

  it.each([undefined, "", "not an address"])("gives none for %j", (value) => {
    expect(contactEmail({ CONTACT_EMAIL: value })).toBeUndefined();
  });
});
