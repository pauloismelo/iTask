// Dates have no time: no time zone of a person or a server may move one.
import { afterEach, describe, expect, it, vi } from "vitest";
import { covers, moved, monthDays, shiftMonth, todayIn } from "@/lib/calendar";
import { readFilters, writeFilters } from "@/lib/ticket-filter";

afterEach(() => vi.unstubAllEnvs());

describe.each(["UTC", "Pacific/Kiritimati", "Pacific/Pago_Pago"])("with the machine in %s", (zone) => {
  it("shows whole weeks from Monday, with the days of the months around", () => {
    vi.stubEnv("TZ", zone);
    const december = monthDays("2026-12");

    expect(december).toHaveLength(35);
    expect([december[0], december[1], december.at(-1)]).toEqual(["2026-11-30", "2026-12-01", "2027-01-03"]);
    expect(monthDays("2028-02")).toContain("2028-02-29");
    // A month that starts on a Monday and ends on a Sunday has nothing around it.
    expect(monthDays("2027-02")).toHaveLength(28);
  });
});

describe("moving between months", () => {
  it("crosses the year both ways", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
  });
});

describe("today", () => {
  it("is the company's, not the machine's", () => {
    const now = new Date("2026-03-01T02:00:00Z");

    expect(todayIn("America/Sao_Paulo", now)).toBe("2026-02-28");
    expect(todayIn("Asia/Tokyo", now)).toBe("2026-03-01");
  });
});

describe("the days a value covers", () => {
  it("is the one day of a date", () => {
    expect(covers("2026-03-10", "2026-03-10")).toBe(true);
    expect(covers("2026-03-10", "2026-03-11")).toBe(false);
  });

  it("is every day of a timeline, across months and years", () => {
    const value = { start: "2026-12-30", end: "2027-01-02" };

    expect(["2026-12-29", "2026-12-30", "2027-01-01", "2027-01-02", "2027-01-03"].map((d) => covers(value, d))).toEqual(
      [false, true, true, true, false],
    );
  });

  it("is none without a value", () => {
    expect(covers(undefined, "2026-03-10")).toBe(false);
  });
});

describe.each(["UTC", "America/Sao_Paulo", "Pacific/Kiritimati"])(
  "a dragged ticket, with the machine in %s",
  (zone) => {
    it("takes the day it is dropped on", () => {
      vi.stubEnv("TZ", zone);

      expect(moved("DATE", "2026-03-10", "2026-03-10", "2027-01-01")).toBe("2027-01-01");
    });

    it("moves a timeline whole, by as many days as it was carried", () => {
      vi.stubEnv("TZ", zone);
      const value = { start: "2026-03-12", end: "2026-03-14" };

      // Carried by its middle day.
      expect(moved("TIMELINE", value, "2026-03-13", "2027-01-01")).toEqual({ start: "2026-12-31", end: "2027-01-02" });
      expect(moved("TIMELINE", value, "2026-03-12", "2026-02-27")).toEqual({ start: "2026-02-27", end: "2026-03-01" });
    });

    it("gets that date when it had none", () => {
      expect(moved("DATE", undefined, undefined, "2026-03-10")).toBe("2026-03-10");
      expect(moved("TIMELINE", undefined, undefined, "2026-03-10")).toEqual({ start: "2026-03-10", end: "2026-03-10" });
    });
  },
);

describe("the month and column in the address", () => {
  const read = (query: string) => readFilters(new URLSearchParams(query), []);

  it("are kept with the view", () => {
    const query = "view=calendar&month=2026-03&column=c1";

    expect(writeFilters(read(query))).toBe(query);
  });

  it("ignore a month that is none", () => {
    expect(read("month=2026-13").month).toBeUndefined();
    expect(read("month=soon").month).toBeUndefined();
  });
});
