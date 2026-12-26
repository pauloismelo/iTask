import { slaMark, type TicketSla } from "./sla";
import { PRIORITIES } from "./ticket";

/** What a person is looking for on a board. It lives in the address, so a reload keeps it. */
export type Filters = {
  q: string;
  status: string[];
  priority: string[];
  assignee: string[];
  sla: string[];
  /** How the board is shown: the table unless said otherwise. Not a filter, but it travels with them. */
  view?: "kanban" | "calendar" | "timeline";
  /** The Calendar's month, as YYYY-MM, and the column that places its tickets. */
  month?: string;
  column?: string;
  /** The Timeline's scale, weeks unless said, and the day its period starts. */
  scale?: "months";
  from?: string;
};

/** What says how the board is looked at, not which tickets: clearing the filters leaves it. */
export const VIEW_KEYS = ["view", "month", "column", "scale", "from"] as const;

export const NO_FILTERS: Filters = { q: "", status: [], priority: [], assignee: [], sla: [] };
/** Values of the assignee filter that are not a person's ID. */
export const ME = "me";
export const UNASSIGNED = "none";
/** The SLA states that can be looked for. */
export const SLA_FILTERS = ["AT_RISK", "BREACHED"] as const;

const LISTS = ["status", "priority", "assignee", "sla"] as const;

// A day that exists: 30 February would otherwise roll over into March.
const isDay = (text: string | null) => {
  const time = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
};

/** `hasSla` is false on a board that shows no SLA to this person: the filter is then left out. */
export function readFilters(params: URLSearchParams, statuses: { id: string }[], hasSla = true): Filters {
  const view = params.get("view");
  const month = params.get("month") ?? "";
  return {
    view: view === "kanban" || view === "calendar" || view === "timeline" ? view : undefined,
    scale: params.get("scale") === "months" ? "months" : undefined,
    from: isDay(params.get("from")) ? params.get("from")! : undefined,
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : undefined,
    column: params.get("column") ?? undefined,
    q: params.get("q") ?? "",
    status: params.getAll("status").filter((id) => statuses.some((status) => status.id === id)),
    priority: params.getAll("priority").filter((value) => (PRIORITIES as readonly string[]).includes(value)),
    assignee: params.getAll("assignee"),
    sla: hasSla ? params.getAll("sla").filter((value) => (SLA_FILTERS as readonly string[]).includes(value)) : [],
  };
}

export function writeFilters(filters: Filters) {
  const params = new URLSearchParams();
  for (const name of VIEW_KEYS) {
    if (filters[name]) params.set(name, filters[name]);
  }
  if (filters.q) params.set("q", filters.q);
  for (const name of LISTS) for (const value of filters[name]) params.append(name, value);
  return params.toString();
}

export const isFiltering = (filters: Filters) =>
  filters.q.trim() !== "" || LISTS.some((name) => filters[name].length > 0);

type Ticket = {
  number: number;
  title: string;
  statusId: string;
  priority: string;
  assignee: { id: string } | null;
  sla?: TicketSla;
};

// Several values of one filter widen it; different filters narrow it.
export function matches(ticket: Ticket, filters: Filters, me: string, now = Date.now()) {
  const { q, status, priority, assignee, sla } = filters;
  const text = q.trim().toLowerCase();
  if (text && !ticket.title.toLowerCase().includes(text) && text.replace(/^#/, "") !== String(ticket.number)) {
    return false;
  }
  const holder = ticket.assignee?.id;
  return (
    (sla.length === 0 || (ticket.sla !== undefined && sla.includes(slaMark(ticket.sla, now)))) &&
    (status.length === 0 || status.includes(ticket.statusId)) &&
    (priority.length === 0 || priority.includes(ticket.priority)) &&
    (assignee.length === 0 ||
      assignee.some((value) => (value === UNASSIGNED ? !holder : holder === (value === ME ? me : value))))
  );
}
