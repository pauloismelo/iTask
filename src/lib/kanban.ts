import { PRIORITIES } from "./ticket";

/** The order of the cards in a column: by priority, as listed, then by number. Not set by hand. */
export function inKanbanOrder<T extends { number: number; priority: (typeof PRIORITIES)[number] }>(cards: T[]) {
  return cards.sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) || a.number - b.number);
}
