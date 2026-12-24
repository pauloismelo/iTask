import { describe, expect, it } from "vitest";
import { fileSize } from "@/lib/file";

describe("the size of a file as shown", () => {
  it.each([
    [1, "1 B"],
    [999, "999 B"],
    [1024, "1 KB"],
    [1536, "1.5 KB"],
    [25 * 1024 * 1024, "25 MB"],
    [1024 * 1024 - 1, "1 MB"],
  ])("%d bytes is %s", (bytes, shown) => expect(fileSize(bytes)).toBe(shown));
});
