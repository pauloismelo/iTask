// A typed field while other people's changes arrive: follow, keep what was typed, or warn.
import { describe, expect, it } from "vitest";
import { adopt, finish, inConflict, start, typed } from "@/lib/held";

const open = { text: "old", base: "old" };

describe("a typed field", () => {
  it("follows the server while untouched", () => {
    expect(adopt(open, "theirs")).toEqual({ text: "theirs", base: "theirs" });
  });

  it("keeps what was typed and warns", () => {
    const held = adopt(typed(open, "mine"), "theirs");
    expect(held.text).toBe("mine");
    expect(inConflict(held, "theirs")).toBe(true);
  });

  it("does not warn when both wrote the same", () => {
    expect(adopt(typed(open, "same "), "same")).toEqual({ text: "same", base: "same" });
  });

  it("does not warn while its own save is on the way, or after it", () => {
    const sending = start(typed(open, "mine"));
    expect(inConflict(adopt(sending, "theirs"), "theirs")).toBe(false);
    // Saved, and typed further meanwhile.
    const after = finish(typed(sending, "mine and more"), true);
    expect(inConflict(adopt(after, "mine"), "mine")).toBe(false);
    expect(adopt(after, "mine").text).toBe("mine and more");
  });

  it("warns when the save was refused because of their change", () => {
    const refused = finish(adopt(start(typed(open, "mine")), "theirs"), false);
    expect(refused.text).toBe("mine");
    expect(inConflict(refused, "theirs")).toBe(true);
  });

  it("takes the form the server gave what was saved", () => {
    const after = finish(start(typed({ text: "1", base: "1" }, "007")), true);
    expect(adopt(after, "7")).toEqual({ text: "7", base: "7" });
  });
});
