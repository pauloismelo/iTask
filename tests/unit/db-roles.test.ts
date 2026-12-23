import { describe, expect, it } from "vitest";
import { assertLocalDatabase, localRolePasswords } from "../../scripts/local-database";

describe("assertLocalDatabase", () => {
  it.each(["localhost:5432", "127.0.0.1:5434", "[::1]:5432"])("accepts %s", (address) => {
    expect(() => assertLocalDatabase(`postgresql://postgres:postgres@${address}/itask`)).not.toThrow();
  });

  it.each([
    "postgresql://postgres:hunter2@db.example.com:5432/itask",
    "postgresql://postgres:hunter2@localhost.example.com:5432/itask",
    // The query string overrides the host before the path.
    "postgresql://postgres:hunter2@localhost:5432/itask?host=db.example.com",
  ])("refuses another host without printing the password: %s", (url) => {
    expect(() => assertLocalDatabase(url)).toThrowError(/only on this machine/);
    expect(() => assertLocalDatabase(url)).not.toThrowError(/hunter2/);
  });

  it("refuses a missing URL", () => {
    expect(() => assertLocalDatabase(undefined)).toThrowError(/MIGRATION_DATABASE_URL/);
  });
});

describe("localRolePasswords", () => {
  it("reads the password of each runtime role from the example file", () => {
    const example = [
      'DATABASE_URL="postgresql://itask_app:app-secret@localhost:5432/itask"',
      'AUTH_DATABASE_URL="postgresql://itask_auth:auth-secret@localhost:5432/itask"',
    ].join("\n");

    expect(localRolePasswords(example)).toEqual({ itask_app: "app-secret", itask_auth: "auth-secret" });
  });
});
