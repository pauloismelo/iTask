import { describe, expect, it } from "vitest";
import { inKanbanOrder } from "@/lib/kanban";
import { NO_FILTERS, readFilters, writeFilters } from "@/lib/ticket-filter";

describe("cards of a column", () => {
  it("are ordered by priority, the most urgent first, then by number", () => {
    const cards = [
      { number: 1, priority: "LOW" },
      { number: 4, priority: "CRITICAL" },
      { number: 3, priority: "MEDIUM" },
      { number: 2, priority: "CRITICAL" },
    ] as const;

    expect(inKanbanOrder([...cards]).map((card) => card.number)).toEqual([2, 4, 3, 1]);
  });
});

describe("the chosen view in the address", () => {
  const read = (query: string) => readFilters(new URLSearchParams(query), []);

  it("is the table unless the address says Kanban", () => {
    expect(read("").view).toBeUndefined();
    expect(read("view=other").view).toBeUndefined();
    expect(read("view=kanban").view).toBe("kanban");
  });

  it("stays through searching, filtering and clearing", () => {
    expect(writeFilters({ ...read("view=kanban"), q: "printer" })).toBe("view=kanban&q=printer");
    expect(writeFilters({ ...NO_FILTERS, view: "kanban" })).toBe("view=kanban");
  });
});
