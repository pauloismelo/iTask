// No "server-only" here: tests import the services that use this.
import type { Tx } from "../db";

/** Who can hold a ticket of a company: its Technicals and every Administrator. */
export function assigneesOf(tx: Tx, workspaceId: string, id?: string) {
  return tx.user.findMany({
    where: {
      id,
      deactivatedAt: null,
      OR: [{ role: "ADMIN" }, { role: "TECHNICAL", memberships: { some: { workspaceId } } }],
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true },
  });
}
