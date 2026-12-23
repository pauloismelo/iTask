import { afterEach, describe, expect, it, vi } from "vitest";

describe("auth route", () => {
  afterEach(() => vi.unstubAllEnvs());

  // The build imports every route, and it must work without database URLs.
  it("can be imported without database URLs", async () => {
    vi.stubEnv("DATABASE_URL", undefined);
    vi.stubEnv("AUTH_DATABASE_URL", undefined);

    const route = await import("@/app/api/auth/[...all]/route");

    expect(route).toHaveProperty("GET");
    expect(route).toHaveProperty("POST");
  });
});
