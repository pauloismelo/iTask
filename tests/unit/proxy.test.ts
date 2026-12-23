import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "@/proxy";

const visit = (path: string, cookie?: string) =>
  proxy(new NextRequest(`http://localhost:3000${path}`, { headers: cookie ? { cookie } : {} }));

describe("proxy", () => {
  it("sends a person without a session cookie to sign-in, remembering the page", () => {
    const location = new URL(visit("/account?x=1").headers.get("location")!);

    expect(location.pathname).toBe("/sign-in");
    expect(location.searchParams.get("next")).toBe("/account?x=1");
  });

  it("does not remember the home page", () => {
    expect(visit("/").headers.get("location")).toBe("http://localhost:3000/sign-in");
  });

  it.each(["/sign-in", "/forgot-password", "/reset-password?token=abc", "/privacy", "/invite/abc"])(
    "leaves %s open",
    (path) => {
      expect(visit(path).headers.get("location")).toBeNull();
    },
  );

  it("does not treat a longer name as a public page", () => {
    expect(visit("/privacy-settings").headers.get("location")).toContain("/sign-in");
  });

  it.each(["better-auth.session_token=a.b", "__Secure-better-auth.session_token=a.b"])(
    "lets a request with %s through",
    (cookie) => {
      expect(visit("/account", cookie).headers.get("location")).toBeNull();
    },
  );
});
