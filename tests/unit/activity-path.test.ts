import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanPath, companyInPath } from "@/server/activity/path";

describe("cleanPath", () => {
  it.each([
    ["/", "/"],
    ["/admin/people", "/admin/people"],
    ["/w/abc", "/w/abc"],
    ["/account?token=secret#part", "/account"],
    ["/sign-in?next=%2Fw%2F1", "/sign-in"],
    ["/invite/SeCrEt-token_123", "/invite/[token]"],
    ["/INVITE/SeCrEt", "/invite/[token]"],
    ["//invite//SeCrEt", "/invite/[token]"],
    ["/%69nvite/SeCrEt", "/invite/[token]"],
    ["/api/auth/reset-password/SeCrEt", "/api/auth/reset-password/[token]"],
    ["/reset-password/SeCrEt", "/reset-password/[token]"],
  ])("turns %s into %s", (path, clean) => {
    expect(cleanPath(path)).toBe(clean);
  });

  it.each(["", "account", "https://evil.example.com/x", "/" + "a".repeat(600), "/bad%", "/a\u0000b"])(
    "refuses %j",
    (path) => expect(cleanPath(path)).toBeNull(),
  );

  it("finds the company only in a company address", () => {
    expect(companyInPath("/w/abc")).toBe("abc");
    expect(companyInPath("/w/abc/later")).toBe("abc");
    expect(companyInPath("/admin/companies")).toBeUndefined();
    expect(companyInPath("/w")).toBeUndefined();
  });
});

describe("vercel.json", () => {
  it("runs the maintenance job once a day", () => {
    const { crons } = JSON.parse(readFileSync("vercel.json", "utf8"));

    expect(crons).toEqual([{ path: "/api/cron/maintenance", schedule: expect.stringMatching(/^\d+ \d+ \* \* \*$/) }]);
  });
});
