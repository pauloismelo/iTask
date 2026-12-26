// The SLA clock counts working time where the company is, whatever the machine's time zone.
import { afterEach, describe, expect, it, vi } from "vitest";
import { addWorking, clockOf, type Rule, targetMs, workingMs } from "@/lib/sla";

afterEach(() => vi.unstubAllEnvs());

const HOUR = 3_600_000;
const at = (instant: string) => Date.parse(instant);
const office = { days: [1, 2, 3, 4, 5], start: 9 * 60, end: 18 * 60, holidays: [] as string[] };
const rule = (edit: Partial<Rule> = {}): Rule => ({
  timeZone: "UTC",
  aroundClock: false,
  hours: office,
  target: { value: 4, unit: "HOURS" },
  ...edit,
});
// 2026-03-02 is a Monday.

describe.each(["UTC", "Pacific/Kiritimati", "America/Sao_Paulo"])("with the machine in %s", (zone) => {
  it("ends three days of a Monday 10:00 on Thursday at 10:00", () => {
    vi.stubEnv("TZ", zone);
    const three = rule({ target: { value: 3, unit: "DAYS" } });

    expect(targetMs(three)).toBe(27 * HOUR);
    expect(addWorking(at("2026-03-02T10:00Z"), targetMs(three), three)).toBe(at("2026-03-05T10:00Z"));
  });

  it("skips nights, weekends and holidays, across years", () => {
    vi.stubEnv("TZ", zone);
    const holidays = rule({ hours: { ...office, holidays: ["2027-01-01"] } });

    // Thursday 16:00 to Monday 10:00, with Friday off: two hours on Thursday and one on Monday.
    expect(workingMs(at("2026-12-31T16:00Z"), at("2027-01-04T10:00Z"), holidays)).toBe(3 * HOUR);
    expect(addWorking(at("2026-12-31T16:00Z"), 3 * HOUR, holidays)).toBe(at("2027-01-04T10:00Z"));
    // Created outside the hours, it starts at the next opening.
    expect(addWorking(at("2026-03-07T12:00Z"), HOUR, rule())).toBe(at("2026-03-09T10:00Z"));
  });

  it("follows the company's clock through daylight saving", () => {
    vi.stubEnv("TZ", zone);
    const york = rule({ timeZone: "America/New_York" });

    // Friday 16:00 (EST) plus four hours is Monday 11:00 (EDT).
    expect(addWorking(at("2026-03-06T21:00Z"), 4 * HOUR, york)).toBe(at("2026-03-09T15:00Z"));
    expect(workingMs(at("2026-03-06T21:00Z"), at("2026-03-09T15:00Z"), york)).toBe(4 * HOUR);
  });
});

describe("a 24/7 clock", () => {
  const always = rule({ aroundClock: true, target: { value: 2, unit: "DAYS" } });

  it("counts every hour, and a day is 24 of them", () => {
    expect(targetMs(always)).toBe(48 * HOUR);
    expect(addWorking(at("2026-03-07T12:00Z"), targetMs(always), always)).toBe(at("2026-03-09T12:00Z"));
    expect(workingMs(at("2026-03-07T12:00Z"), at("2026-03-07T11:00Z"), always)).toBe(0);
  });
});

describe("the state of a clock", () => {
  const createdAt = at("2026-03-02T09:00Z");
  const state = (now: string, edit: { stoppedAt?: string; pauses?: [string, string?][] } = {}) =>
    clockOf(
      {
        createdAt,
        now: at(now),
        stoppedAt: edit.stoppedAt ? at(edit.stoppedAt) : undefined,
        pauses: edit.pauses?.map(([from, to]) => ({ from: at(from), to: to ? at(to) : undefined })),
      },
      rule(),
    );

  it("is on track, then at risk at 80%, then breached", () => {
    expect(state("2026-03-02T12:00Z")).toEqual({ state: "ON_TRACK", dueAt: at("2026-03-02T13:00Z") });
    expect(state("2026-03-02T12:12Z").state).toBe("AT_RISK");
    expect(state("2026-03-02T13:00Z").state).toBe("AT_RISK");
    expect(state("2026-03-02T13:01Z").state).toBe("BREACHED");
  });

  it("is met or breached once stopped, whatever the time is", () => {
    expect(state("2026-04-01T09:00Z", { stoppedAt: "2026-03-02T13:00Z" }).state).toBe("MET");
    expect(state("2026-04-01T09:00Z", { stoppedAt: "2026-03-02T14:00Z" }).state).toBe("BREACHED");
  });

  it("does not count pauses, and has no due date while paused", () => {
    const waited: [string, string?][] = [["2026-03-02T10:00Z", "2026-03-02T15:00Z"]];

    expect(state("2026-03-02T16:00Z", { pauses: waited })).toEqual({
      state: "ON_TRACK",
      dueAt: at("2026-03-02T18:00Z"),
    });
    expect(state("2026-03-20T09:00Z", { pauses: [["2026-03-02T10:00Z"]] })).toEqual({ state: "PAUSED" });
  });

  it("stays breached, and keeps its due date, when paused after it", () => {
    expect(state("2026-03-03T09:00Z", { pauses: [["2026-03-02T15:00Z"]] })).toEqual({
      state: "BREACHED",
      dueAt: at("2026-03-02T13:00Z"),
    });
  });
});
