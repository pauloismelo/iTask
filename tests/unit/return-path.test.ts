import { describe, expect, it } from "vitest";
import { safeReturnPath } from "@/lib/return-path";

describe("safeReturnPath", () => {
  it.each(["/", "/account", "/w/abc?tab=1#top"])("keeps the internal path %s", (path) => {
    expect(safeReturnPath(path)).toBe(path);
  });

  it.each([
    undefined,
    "",
    "account",
    "https://evil.example.com",
    "//evil.example.com",
    "/\\evil.example.com",
    "/\t/evil.example.com",
    "/\n/evil.example.com",
    "javascript:alert(1)",
    "/..//evil.example.com",
    ["/account", "/w/1"],
  ])("replaces %j with the home page", (value) => {
    expect(safeReturnPath(value)).toBe("/");
  });
});
