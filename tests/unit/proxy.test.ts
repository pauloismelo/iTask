import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { config, proxy } from "@/proxy";

const visit = (path: string, cookie?: string) =>
  proxy(new NextRequest(`http://localhost:3000${path}`, { headers: cookie ? { cookie } : {} }));

describe("proxy", () => {
  it("sends a person without a session cookie to sign-in, remembering the page", () => {
    const location = new URL(visit("/account?x=1").headers.get("location")!);

    expect(location.pathname).toBe("/sign-in");
    expect(location.searchParams.get("next")).toBe("/account?x=1");
  });

  it("shows a visitor the landing page at the home address", () => {
    const response = visit("/");

    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-rewrite")).toBe("http://localhost:3000/welcome");
  });

  it("keeps the home of a person with a session", () => {
    const response = visit("/", "better-auth.session_token=a.b");

    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
    expect(response.headers.get("location")).toBeNull();
  });

  it("leaves the landing page's files open", () => {
    const matches = (path: string) => new RegExp(`^${config.matcher}$`).test(path);

    expect(matches("/landing/tour.mp4")).toBe(false);
    expect(matches("/account")).toBe(true);
  });

  it.each(["/sign-in", "/forgot-password", "/reset-password?token=abc", "/privacy", "/invite/abc", "/welcome"])(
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
