import { describe, expect, it } from "vitest";
import { type Filters, isFiltering, matches, NO_FILTERS, readFilters, writeFilters } from "@/lib/ticket-filter";

const ticket = (over: Partial<Parameters<typeof matches>[0]> = {}) => ({
  number: 2,
  title: "Printer is Broken",
  statusId: "new",
  priority: "MEDIUM",
  assignee: null as { id: string } | null,
  ...over,
});
const find = (over: Partial<Filters>, seen = ticket(), me = "me-id") => matches(seen, { ...NO_FILTERS, ...over }, me);

describe("searching", () => {
  it("finds by part of the title, ignoring case", () => {
    expect(find({ q: "  printer IS " })).toBe(true);
    expect(find({ q: "server" })).toBe(false);
  });

  it("finds by the whole number, with or without #", () => {
    expect(find({ q: "2" })).toBe(true);
    expect(find({ q: "#2" })).toBe(true);
    expect(find({ q: "2" }, ticket({ number: 20 }))).toBe(false);
    expect(find({ q: "#" })).toBe(false);
  });

  it("still finds a number written in the title", () => {
    expect(find({ q: "404" }, ticket({ title: "Error 404" }))).toBe(true);
  });
});

describe("filtering", () => {
  it("widens with several values of one filter", () => {
    expect(find({ status: ["done", "new"] })).toBe(true);
    expect(find({ priority: ["HIGH", "LOW"] })).toBe(false);
  });

  it("narrows with different filters and the search", () => {
    expect(find({ status: ["new"], priority: ["MEDIUM"], q: "printer" })).toBe(true);
    expect(find({ status: ["new"], priority: ["HIGH"] })).toBe(false);
    expect(find({ status: ["new"], q: "server" })).toBe(false);
  });

  it("knows the unassigned, me and a person by ID", () => {
    const mine = ticket({ assignee: { id: "me-id" } });
    const theirs = ticket({ assignee: { id: "tina" } });
    expect(find({ assignee: ["none"] })).toBe(true);
    expect(find({ assignee: ["none"] }, mine)).toBe(false);
    expect(find({ assignee: ["me"] }, mine)).toBe(true);
    expect(find({ assignee: ["me"] }, theirs)).toBe(false);
    expect(find({ assignee: ["tina", "none"] }, theirs)).toBe(true);
  });
});

describe("the address", () => {
  const statuses = [{ id: "new" }, { id: "done" }];

  it("keeps the whole choice", () => {
    const chosen: Filters = { q: "a & b", status: ["new", "done"], priority: ["HIGH"], assignee: ["me", "none"], sla: ["BREACHED"] };
    expect(readFilters(new URLSearchParams(writeFilters(chosen)), statuses)).toEqual(chosen);
    expect(writeFilters(NO_FILTERS)).toBe("");
  });

  it("drops a status or priority that does not exist", () => {
    const params = new URLSearchParams("status=gone&status=new&priority=URGENT&other=1");
    expect(readFilters(params, statuses)).toEqual({ ...NO_FILTERS, status: ["new"] });
  });

  it("is filtering only when something is chosen", () => {
    expect(isFiltering(NO_FILTERS)).toBe(false);
    expect(isFiltering({ ...NO_FILTERS, q: "   " })).toBe(false);
    expect(isFiltering({ ...NO_FILTERS, assignee: ["me"] })).toBe(true);
  });
});
