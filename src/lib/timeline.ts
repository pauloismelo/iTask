import { shiftMonth } from "./calendar";
import type { CellValue, Timeline } from "./column";

export type Scale = "weeks" | "months";
export type Period = { first: string; last: string; days: number };

// As on the Calendar: a date is its text, and arithmetic is done in UTC.
const DAY = 86_400_000;
const parse = (day: string) => Date.parse(`${day}T00:00:00Z`);
const text = (time: number) => new Date(time).toISOString().slice(0, 10);

export const addDays = (day: string, by: number) => text(parse(day) + by * DAY);
export const daysBetween = (from: string, to: string) => Math.round((parse(to) - parse(from)) / DAY);

const monday = (day: string) => addDays(day, -((new Date(parse(day)).getUTCDay() + 6) % 7));

/** Six weeks, or twelve months. Without a start in the address, a little before today. */
export function periodOf(scale: Scale, today: string, from?: string): Period {
  let first: string;
  let next: string;
  if (scale === "weeks") {
    first = from ? monday(from) : addDays(monday(today), -7);
    next = addDays(first, 42);
  } else {
    const month = from ? from.slice(0, 7) : shiftMonth(today.slice(0, 7), -1);
    first = `${month}-01`;
    next = `${shiftMonth(month, 12)}-01`;
  }
  return { first, last: addDays(next, -1), days: daysBetween(first, next) };
}

/** Where the period starts after moving it: four weeks, or three months. */
export function shiftPeriod(scale: Scale, first: string, by: 1 | -1) {
  return scale === "weeks" ? addDays(first, 28 * by) : `${shiftMonth(first.slice(0, 7), 3 * by)}-01`;
}

/** The first and last day of a Date or Timeline value. */
export function spanOf(value: CellValue | undefined): Timeline | undefined {
  if (!value) return undefined;
  return typeof value === "string" ? { start: value, end: value } : (value as Timeline);
}

/** Where a bar goes in the period, in days, or the side it is on when none of it is inside. */
export function place({ start, end }: Timeline, period: Period) {
  if (end < period.first) return "before";
  if (start > period.last) return "after";
  const cutStart = start < period.first;
  const cutEnd = end > period.last;
  const offset = cutStart ? 0 : daysBetween(period.first, start);
  const length = (cutEnd ? period.days : daysBetween(period.first, end) + 1) - offset;
  return { offset, length, cutStart, cutEnd };
}

/** A Timeline with one of its ends taken to another day. It cannot cross the other one. */
export function stretched({ start, end }: Timeline, side: "start" | "end", to: string): Timeline {
  return side === "start" ? { start: to < end ? to : end, end } : { start, end: to > start ? to : start };
}
