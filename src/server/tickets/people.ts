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

/** Who can be named in a Person column: everyone with access to the company. For staff only. */
export async function peopleOf(tx: Tx, workspaceId: string, id?: string) {
  // IDs first: filtering the whole table would check every person against the read policies.
  const members = await tx.workspaceMember.findMany({ where: { workspaceId, userId: id }, select: { userId: true } });
  const admins = await tx.$queryRaw<{ id: string }[]>`SELECT app.admin_ids() AS id`;
  const ids = [...members.map((m) => m.userId), ...admins.map((a) => a.id)];
  return tx.user.findMany({
    where: { id: { in: id ? ids.filter((found) => found === id) : ids }, deactivatedAt: null },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true },
  });
}
