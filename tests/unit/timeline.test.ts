// Dates have no time: no time zone of a person or a server may move a bar.
import { afterEach, describe, expect, it, vi } from "vitest";
import { periodOf, place, shiftPeriod, spanOf, stretched } from "@/lib/timeline";
import { readFilters, writeFilters } from "@/lib/ticket-filter";

afterEach(() => vi.unstubAllEnvs());

describe.each(["UTC", "Pacific/Kiritimati", "Pacific/Pago_Pago"])("with the machine in %s", (zone) => {
  it("shows six weeks from the Monday of the week before today", () => {
    vi.stubEnv("TZ", zone);

    // Friday, 2026-12-25.
    expect(periodOf("weeks", "2026-12-25")).toEqual({ first: "2026-12-14", last: "2027-01-24", days: 42 });
    // A Monday and a Sunday belong to the week that starts on that Monday.
    expect(periodOf("weeks", "2026-12-21").first).toBe("2026-12-14");
    expect(periodOf("weeks", "2026-12-27").first).toBe("2026-12-14");
  });

  it("shows twelve months from the month before today", () => {
    vi.stubEnv("TZ", zone);

    expect(periodOf("months", "2027-01-15")).toEqual({ first: "2026-12-01", last: "2027-11-30", days: 365 });
    // With a leap day.
    expect(periodOf("months", "2028-02-01").days).toBe(366);
  });

  it("starts where the address says, on a whole week or month", () => {
    vi.stubEnv("TZ", zone);

    expect(periodOf("weeks", "2026-12-25", "2026-03-04").first).toBe("2026-03-02");
    expect(periodOf("months", "2026-12-25", "2026-03-04").first).toBe("2026-03-01");
  });
});

describe("moving the period", () => {
  it("goes four weeks, or three months, across the year", () => {
    expect(shiftPeriod("weeks", "2026-12-14", 1)).toBe("2027-01-11");
    expect(shiftPeriod("weeks", "2027-01-11", -1)).toBe("2026-12-14");
    expect(shiftPeriod("months", "2026-12-01", 1)).toBe("2027-03-01");
    expect(shiftPeriod("months", "2027-02-01", -1)).toBe("2026-11-01");
  });
});

describe("a bar", () => {
  const period = { first: "2026-12-14", last: "2027-01-24", days: 42 };

  it("is one day for a date, and every day of a timeline", () => {
    expect(spanOf("2026-12-14")).toEqual({ start: "2026-12-14", end: "2026-12-14" });
    expect(place(spanOf("2026-12-14")!, period)).toEqual({ offset: 0, length: 1, cutStart: false, cutEnd: false });
    expect(place({ start: "2026-12-30", end: "2027-01-02" }, period)).toMatchObject({ offset: 16, length: 4 });
    expect(spanOf(undefined)).toBeUndefined();
  });

  it("is cut at the edges of the period", () => {
    expect(place({ start: "2026-12-01", end: "2026-12-15" }, period)).toEqual({
      offset: 0,
      length: 2,
      cutStart: true,
      cutEnd: false,
    });
    expect(place({ start: "2027-01-24", end: "2027-03-01" }, period)).toEqual({
      offset: 41,
      length: 1,
      cutStart: false,
      cutEnd: true,
    });
  });

  it("is told apart when it is all before or all after", () => {
    expect(place({ start: "2026-12-01", end: "2026-12-13" }, period)).toBe("before");
    expect(place({ start: "2027-01-25", end: "2027-01-25" }, period)).toBe("after");
  });
});

describe("stretching an end", () => {
  const value = { start: "2026-12-30", end: "2027-01-02" };

  it("changes that date only", () => {
    expect(stretched(value, "start", "2026-12-28")).toEqual({ start: "2026-12-28", end: "2027-01-02" });
    expect(stretched(value, "end", "2027-01-05")).toEqual({ start: "2026-12-30", end: "2027-01-05" });
  });

  it("stops at one day, never crossing the other", () => {
    expect(stretched(value, "start", "2027-02-01")).toEqual({ start: "2027-01-02", end: "2027-01-02" });
    expect(stretched(value, "end", "2026-01-01")).toEqual({ start: "2026-12-30", end: "2026-12-30" });
  });
});

describe("the scale and start in the address", () => {
  const read = (query: string) => readFilters(new URLSearchParams(query), []);

  it("are kept with the view and column", () => {
    const query = "view=timeline&column=c1&scale=months&from=2026-03-01";

    expect(writeFilters(read(query))).toBe(query);
  });

  it("ignore what is neither", () => {
    expect(read("scale=days").scale).toBeUndefined();
    expect(read("from=2026-02-30").from).toBeUndefined();
    expect(read("from=soon").from).toBeUndefined();
  });
});
