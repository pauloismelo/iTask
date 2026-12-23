import { describe, expect, it } from "vitest";
import { passwordFailure, signInFailure } from "@/lib/auth-failure";

describe("signInFailure", () => {
  it.each([
    [401, "INVALID_EMAIL_OR_PASSWORD"],
    [401, undefined],
    [403, "EMAIL_NOT_VERIFIED"],
    [400, "INVALID_EMAIL"],
  ])("gives one message for %s %s", (status, code) => {
    expect(signInFailure({ status, code })).toBe("invalidCredentials");
  });

  it("separates the attempt limit and outages", () => {
    expect(signInFailure({ status: 429 })).toBe("tooManyAttempts");
    expect(signInFailure({ status: 500 })).toBe("unavailable");
    expect(signInFailure({ status: 0 })).toBe("unavailable");
  });
});

describe("passwordFailure", () => {
  it.each([
    [400, "INVALID_PASSWORD", "wrongCurrentPassword"],
    [400, "PASSWORD_TOO_SHORT", "passwordLength"],
    [400, "PASSWORD_TOO_LONG", "passwordLength"],
    [400, "INVALID_TOKEN", "invalidLink"],
    [401, undefined, "signedOut"],
    [429, undefined, "tooManyAttempts"],
    [500, undefined, "unavailable"],
  ])("explains %s %s", (status, code, key) => {
    expect(passwordFailure({ status, code })).toBe(key);
  });
});
