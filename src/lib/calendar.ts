import type { CellValue, Timeline } from "./column";

// A date is its text, YYYY-MM-DD, and arithmetic is done in UTC: no time zone can move it.
const DAY = 86_400_000;
const parse = (day: string) => Date.parse(`${day}T00:00:00Z`);
const text = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The days of the month's grid: whole weeks from Monday, so with some of the months around. */
export function monthDays(month: string) {
  const first = parse(`${month}-01`);
  // Days since the Monday: Sunday is 0 to JavaScript.
  const start = first - ((new Date(first).getUTCDay() + 6) % 7) * DAY;
  const next = parse(`${shiftMonth(month, 1)}-01`);
  const length = Math.ceil((next - start) / (7 * DAY)) * 7;
  return Array.from({ length }, (_, at) => text(start + at * DAY));
}

export function shiftMonth(month: string, by: number) {
  const [year, number] = month.split("-").map(Number);
  return text(Date.UTC(year, number - 1 + by, 1)).slice(0, 7);
}

/** Today where the company is. */
export function todayIn(timeZone: string, now = new Date()) {
  // en-CA writes dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Whether a Date or Timeline value puts its ticket on this day. */
export function covers(value: CellValue | undefined, day: string) {
  if (!value) return false;
  if (typeof value === "string") return value === day;
  const { start, end } = value as Timeline;
  return start <= day && day <= end;
}

/**
 * The value of a ticket carried from one day of the month to another. A Timeline moves whole, by the
 * days between the two. Without a date there is no day it came from, and it starts and ends here.
 */
export function moved(type: "DATE" | "TIMELINE", value: CellValue | undefined, from: string | undefined, to: string) {
  if (type === "DATE") return to;
  if (!value || !from) return { start: to, end: to };
  const by = parse(to) - parse(from);
  const { start, end } = value as Timeline;
  return { start: text(parse(start) + by), end: text(parse(end) + by) };
}
