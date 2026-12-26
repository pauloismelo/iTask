import { describe, expect, it } from "vitest";
import { DEFAULT_TARGETS, type Rule, slaMark, type TicketSla } from "@/lib/sla";
import { matches, NO_FILTERS, readFilters, writeFilters } from "@/lib/ticket-filter";

const HOUR = 3_600_000;
const rule = (value: number): Rule => ({
  timeZone: "UTC",
  aroundClock: true,
  hours: { days: [1, 2, 3, 4, 5], start: 540, end: 1080, holidays: [] },
  target: { ...DEFAULT_TARGETS.LOW.response, value },
});
// First response in 1 hour, resolution in 10.
const sla = (over: { responded?: number; resolved?: number; waiting?: number } = {}): TicketSla => ({
  createdAt: 0,
  pauses: over.waiting === undefined ? [] : [{ from: over.waiting * HOUR }],
  response: { rule: rule(1), stoppedAt: over.responded === undefined ? undefined : over.responded * HOUR },
  resolution: { rule: rule(10), stoppedAt: over.resolved === undefined ? undefined : over.resolved * HOUR },
});

describe("a ticket's mark on the board", () => {
  it("is the worst state of the clocks still running", () => {
    expect(slaMark(sla(), 0.5 * HOUR)).toBe("ON_TRACK");
    expect(slaMark(sla(), 0.9 * HOUR)).toBe("AT_RISK");
    expect(slaMark(sla(), 2 * HOUR)).toBe("BREACHED");
    expect(slaMark(sla({ waiting: 0.5 }), 5 * HOUR)).toBe("PAUSED");
    // A response that came late no longer counts while the resolution runs.
    expect(slaMark(sla({ responded: 2 }), 3 * HOUR)).toBe("ON_TRACK");
    expect(slaMark(sla({ responded: 2 }), 9 * HOUR)).toBe("AT_RISK");
  });

  it("says, once both stopped, whether both were met", () => {
    expect(slaMark(sla({ responded: 0.5, resolved: 9.5 }), 100 * HOUR)).toBe("MET");
    expect(slaMark(sla({ responded: 2, resolved: 9 }), 100 * HOUR)).toBe("BREACHED");
    expect(slaMark(sla({ responded: 0.5, resolved: 11 }), 100 * HOUR)).toBe("BREACHED");
  });
});

describe("the SLA filter", () => {
  const ticket = { number: 1, title: "Printer", statusId: "new", priority: "LOW", assignee: null, sla: sla() };
  const found = (chosen: string[], at: number, seen: typeof ticket | Omit<typeof ticket, "sla"> = ticket) =>
    matches(seen, { ...NO_FILTERS, sla: chosen }, "me", at * HOUR);

  it("goes by the mark at this moment", () => {
    expect(found(["AT_RISK"], 0.9)).toBe(true);
    expect(found(["BREACHED"], 0.9)).toBe(false);
    expect(found(["BREACHED"], 2)).toBe(true);
    expect(found(["AT_RISK", "BREACHED"], 2)).toBe(true);
    expect(found(["BREACHED"], 2, { ...ticket, sla: undefined })).toBe(false);
  });

  it("lives in the address, only where the board has SLA", () => {
    const params = new URLSearchParams("sla=BREACHED&sla=MET&sla=nonsense");
    expect(readFilters(params, []).sla).toEqual(["BREACHED"]);
    expect(readFilters(params, [], false).sla).toEqual([]);
    expect(writeFilters(readFilters(params, []))).toBe("sla=BREACHED");
  });
});
