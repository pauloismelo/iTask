// The SLA clock. No server or client code here: the server answers with it and the board keeps it
// moving. Instants are milliseconds; days and hours are those of the company's time zone.

export type Hours = {
  /** Working days of the week: 1 is Monday, 7 is Sunday. */
  days: number[];
  /** Minutes from midnight, up to 1440. */
  start: number;
  end: number;
  /** Dates, YYYY-MM-DD, on which nothing counts. */
  holidays: string[];
};
export type Target = { value: number; unit: "HOURS" | "DAYS" };
export type Rule = { timeZone: string; aroundClock: boolean; hours: Hours; target: Target };
export type Pause = { from: number; to?: number };
export type ClockState = "ON_TRACK" | "AT_RISK" | "BREACHED" | "PAUSED" | "MET";

export const PRIORITY_NAMES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
export type PriorityName = (typeof PRIORITY_NAMES)[number];
/** What one priority promises, and which clock counts it. */
export type PriorityTargets = { response: Target; resolution: Target; aroundClock: boolean };

export const DEFAULT_DAYS = [1, 2, 3, 4, 5];
export const DEFAULT_START = 9 * 60;
export const DEFAULT_END = 18 * 60;

const of = (value: number, unit: Target["unit"]): Target => ({ value, unit });
export const DEFAULT_TARGETS: Record<PriorityName, PriorityTargets> = {
  CRITICAL: { response: of(1, "HOURS"), resolution: of(8, "HOURS"), aroundClock: false },
  HIGH: { response: of(4, "HOURS"), resolution: of(24, "HOURS"), aroundClock: false },
  MEDIUM: { response: of(8, "HOURS"), resolution: of(3, "DAYS"), aroundClock: false },
  LOW: { response: of(24, "HOURS"), resolution: of(5, "DAYS"), aroundClock: false },
};

const MINUTE = 60_000;
const DAY = 86_400_000;
/** Where "at risk" starts. */
const RISK = 0.8;
/** A search for a due date gives up after this many days: ten years. */
const FAR = 3_660;

const formats = new Map<string, Intl.DateTimeFormat>();

/** What the clock on the company's wall shows at an instant, read as if it were UTC. */
function wall(instant: number, timeZone: string) {
  let format = formats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formats.set(timeZone, format);
  }
  const parts = Object.fromEntries(format.formatToParts(instant).map((part) => [part.type, Number(part.value)]));
  const seconds = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return seconds + (((instant % 1000) + 1000) % 1000);
}

/** The instant at which the company's wall clock shows this. */
function instantOf(shown: number, timeZone: string) {
  const first = shown - (wall(shown, timeZone) - shown);
  // Asked again there: around a change of daylight saving the first offset may be the wrong one.
  return shown - (wall(first, timeZone) - first);
}

// Finding an instant from a wall clock is slow, and a board asks for the same days for every ticket.
const windows = new Map<string, readonly [number, number]>();

/** The working window of the day that starts at this wall-clock midnight, if it has one. */
function windowOf(midnight: number, { hours, timeZone }: Rule) {
  const date = new Date(midnight);
  const day = date.getUTCDay() || 7;
  if (!hours.days.includes(day) || hours.holidays.includes(date.toISOString().slice(0, 10))) return undefined;
  const key = `${timeZone} ${midnight + hours.start * MINUTE} ${midnight + hours.end * MINUTE}`;
  let window = windows.get(key);
  if (!window) {
    window = [instantOf(midnight + hours.start * MINUTE, timeZone), instantOf(midnight + hours.end * MINUTE, timeZone)];
    windows.set(key, window);
  }
  return window;
}

const midnightOf = (instant: number, timeZone: string) => Math.floor(wall(instant, timeZone) / DAY) * DAY;

/** How much of the time between two instants counts. */
export function workingMs(from: number, to: number, rule: Rule) {
  if (to <= from) return 0;
  if (rule.aroundClock) return to - from;
  let total = 0;
  for (let day = midnightOf(from, rule.timeZone); day <= midnightOf(to, rule.timeZone); day += DAY) {
    const window = windowOf(day, rule);
    if (window) total += Math.max(0, Math.min(to, window[1]) - Math.max(from, window[0]));
  }
  return total;
}

/** The instant at which this much working time has passed. None if the company never works. */
export function addWorking(from: number, amount: number, rule: Rule) {
  if (rule.aroundClock) return from + amount;
  let left = amount;
  const first = midnightOf(from, rule.timeZone);
  for (let day = first; day < first + FAR * DAY; day += DAY) {
    const window = windowOf(day, rule);
    if (!window) continue;
    const start = Math.max(from, window[0]);
    const room = window[1] - start;
    if (room <= 0) continue;
    if (left <= room) return start + left;
    left -= room;
  }
  return undefined;
}

/** A day of a target is one working day, or 24 hours around the clock. Hours are working hours. */
export function targetMs({ target, aroundClock, hours }: Rule) {
  if (target.unit === "HOURS") return target.value * 60 * MINUTE;
  return target.value * (aroundClock ? DAY : (hours.end - hours.start) * MINUTE);
}

/**
 * Where one clock stands. `stoppedAt` is when what it waited for happened. A pause without an end
 * is going on now.
 */
export function clockOf(
  { createdAt, stoppedAt, pauses = [], now }: { createdAt: number; stoppedAt?: number; pauses?: Pause[]; now: number },
  rule: Rule,
): { state: ClockState; dueAt?: number } {
  const end = stoppedAt ?? now;
  const target = targetMs(rule);
  let waited = 0;
  // The due date moves by what was waited before it. A wait that began later does not move it.
  let dueAt = addWorking(createdAt, target, rule);
  for (const pause of [...pauses].sort((a, b) => a.from - b.from)) {
    const from = Math.max(pause.from, createdAt);
    const spent = workingMs(from, Math.min(pause.to ?? end, end), rule);
    waited += spent;
    if (dueAt === undefined || from >= dueAt) continue;
    dueAt = pause.to === undefined && stoppedAt === undefined ? undefined : addWorking(dueAt, spent, rule);
  }
  const used = workingMs(createdAt, end, rule) - waited;

  let state: ClockState;
  if (used > target) state = "BREACHED";
  else if (stoppedAt !== undefined) state = "MET";
  else if (pauses.some((pause) => pause.to === undefined)) state = "PAUSED";
  else state = used >= target * RISK ? "AT_RISK" : "ON_TRACK";
  return dueAt === undefined ? { state } : { state, dueAt };
}

/** What the staff's screen is given about a ticket, to tell where its clocks stand at any time. */
export type TicketSla = {
  createdAt: number;
  pauses: Pause[];
  response: { stoppedAt?: number; rule: Rule };
  resolution: { stoppedAt?: number; rule: Rule };
};

export function clocksOf({ createdAt, pauses, response, resolution }: TicketSla, now: number) {
  const clock = ({ stoppedAt, rule }: TicketSla["response"]) => ({
    ...clockOf({ createdAt, stoppedAt, pauses, now }, rule),
    stoppedAt,
  });
  return { response: clock(response), resolution: clock(resolution) };
}

const WORST: ClockState[] = ["BREACHED", "AT_RISK", "PAUSED", "ON_TRACK", "MET"];

/**
 * The one state a board shows for a ticket: the worst of the clocks still running or, once both
 * stopped, whether both were met.
 */
export function slaMark(sla: TicketSla, now: number) {
  const { response, resolution } = clocksOf(sla, now);
  const running = [response, resolution].filter((clock) => clock.stoppedAt === undefined);
  const states = (running.length > 0 ? running : [response, resolution]).map((clock) => clock.state);
  return WORST.find((state) => states.includes(state))!;
}
