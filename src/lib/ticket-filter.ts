import { PRIORITIES } from "./ticket";

/** What a person is looking for on a board. It lives in the address, so a reload keeps it. */
export type Filters = {
  q: string;
  status: string[];
  priority: string[];
  assignee: string[];
  /** How the board is shown: the table unless said otherwise. Not a filter, but it travels with them. */
  view?: "kanban";
};

export const NO_FILTERS: Filters = { q: "", status: [], priority: [], assignee: [] };
/** Values of the assignee filter that are not a person's ID. */
export const ME = "me";
export const UNASSIGNED = "none";

const LISTS = ["status", "priority", "assignee"] as const;

export function readFilters(params: URLSearchParams, statuses: { id: string }[]): Filters {
  return {
    view: params.get("view") === "kanban" ? "kanban" : undefined,
    q: params.get("q") ?? "",
    status: params.getAll("status").filter((id) => statuses.some((status) => status.id === id)),
    priority: params.getAll("priority").filter((value) => (PRIORITIES as readonly string[]).includes(value)),
    assignee: params.getAll("assignee"),
  };
}

export function writeFilters(filters: Filters) {
  const params = new URLSearchParams();
  if (filters.view) params.set("view", filters.view);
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
};

// Several values of one filter widen it; different filters narrow it.
export function matches(ticket: Ticket, filters: Filters, me: string) {
  const { q, status, priority, assignee } = filters;
  const text = q.trim().toLowerCase();
  if (text && !ticket.title.toLowerCase().includes(text) && text.replace(/^#/, "") !== String(ticket.number)) {
    return false;
  }
  const holder = ticket.assignee?.id;
  return (
    (status.length === 0 || status.includes(ticket.statusId)) &&
    (priority.length === 0 || priority.includes(ticket.priority)) &&
    (assignee.length === 0 ||
      assignee.some((value) => (value === UNASSIGNED ? !holder : holder === (value === ME ? me : value))))
  );
}
