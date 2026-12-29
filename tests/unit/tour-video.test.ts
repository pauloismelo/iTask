import { statSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("the landing page's video", () => {
  it("is committed, with its poster, and is at most 8 MB", () => {
    expect(statSync("public/landing/tour.mp4").size).toBeLessThanOrEqual(8 * 1024 * 1024);
    expect(statSync("public/landing/tour-poster.jpg").size).toBeGreaterThan(0);
  });
});
