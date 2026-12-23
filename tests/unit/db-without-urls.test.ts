import { afterAll, describe, expect, it, vi } from "vitest";

// The build imports every page, and it must work without database URLs.
describe("without database URLs", () => {
  vi.stubEnv("DATABASE_URL", undefined);
  vi.stubEnv("AUTH_DATABASE_URL", undefined);
  afterAll(() => vi.unstubAllEnvs());

  it("can import everything a page imports", async () => {
    await expect(import("@/server/actor")).resolves.toHaveProperty("requirePageActor");
  });

  it("fails on first use, naming the variable", async () => {
    const { withActor, authDb } = await import("@/server/db");

    await expect(async () => withActor({ id: "x", meta: {} }, async () => 1)).rejects.toThrow(
      "DATABASE_URL is not set",
    );
    expect(() => authDb.user).toThrow("AUTH_DATABASE_URL is not set");
  });
});
