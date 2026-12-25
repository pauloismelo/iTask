// Which rows and comments are highlighted after other people's changes arrive.
import { describe, expect, it } from "vitest";
import { freshIds } from "@/lib/fresh";

const before = new Map([
  ["a", "1"],
  ["b", "1"],
]);

describe("freshIds", () => {
  it("picks what is new or changed, and nothing else", () => {
    const now = [
      { id: "a", version: "1" },
      { id: "b", version: "2" },
      { id: "c", version: "1" },
    ];
    expect(freshIds(before, now)).toEqual(["b", "c"]);
  });

  it("leaves out what is the person's own", () => {
    expect(freshIds(before, [{ id: "c", version: "1", mine: true }])).toEqual([]);
  });
});
