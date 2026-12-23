import { describe, expect, it } from "vitest";
import { parseTimeZone } from "@/lib/time-zone";

describe("parseTimeZone", () => {
  it.each(["UTC", "America/Sao_Paulo", "America/Argentina/Buenos_Aires", "Asia/Kolkata", "Etc/GMT+3"])(
    "accepts %s as written",
    (zone) => expect(parseTimeZone(zone)).toBe(zone),
  );

  it("corrects the case", () => {
    expect(parseTimeZone("america/sao_paulo")).toBe("America/Sao_Paulo");
  });

  it.each(["", "Mars/Olympus", "+03:00", "-0300", "EST", "America/Sao Paulo"])("refuses %j", (zone) => {
    expect(parseTimeZone(zone)).toBeNull();
  });
});
