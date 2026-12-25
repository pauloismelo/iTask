/** A row or comment as it is now. `version` is anything that differs when it does. */
export type Item = { id: string; version: string; mine?: boolean };

/** Those that are new or changed since `before`, leaving out the person's own. */
export function freshIds(before: ReadonlyMap<string, string>, now: Item[]) {
  return now.filter((item) => !item.mine && before.get(item.id) !== item.version).map((item) => item.id);
}
