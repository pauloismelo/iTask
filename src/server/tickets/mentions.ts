// No "server-only" here: tests import the services that use this.
import type { Tx } from "../db";
import { assigneesOf } from "./people";

type Item = {
  id: string;
  workspaceId: string;
  parentId: string | null;
  requesterId: string;
  assigneeId: string | null;
  parent: { requesterId: string; assigneeId: string | null } | null;
};

/** `staff` tells who may be named in an internal note. */
export type Mentionable = { id: string; name: string; staff: boolean };

/**
 * Who this person may mention in a comment on a ticket or subitem. The database has the same rule
 * (app.can_mention) and refuses anyone else; this is what to offer.
 */
export async function mentionable(tx: Tx, actorId: string, role: string, item: Item, excluding?: string) {
  const requesterId = item.parent?.requesterId ?? item.requesterId;
  const { workspaceId } = item;
  const access = { memberships: { some: { workspaceId } } };
  let people: Mentionable[];

  if (role === "USER") {
    // Only who is already there: in it, or in the ticket of a subitem.
    const comments = await tx.comment.findMany({
      where: {
        ticketId: { in: item.parentId ? [item.id, item.parentId] : [item.id] },
        id: excluding ? { not: excluding } : undefined,
        internal: false,
        deletedAt: null,
      },
      select: { authorId: true, mentions: { select: { userId: true } } },
    });
    const ids = [
      item.assigneeId,
      item.parent?.assigneeId,
      ...comments.flatMap((c) => [c.authorId, ...c.mentions.map((m) => m.userId)]),
    ].filter((id): id is string => !!id);
    const found = await tx.user.findMany({
      where: {
        id: { in: ids },
        deactivatedAt: null,
        OR: [{ role: "ADMIN" }, { role: "TECHNICAL", ...access }, { id: requesterId, ...access }],
      },
      select: { id: true, name: true, role: true },
    });
    people = found.map(({ id, name, role }) => ({ id, name, staff: role !== "USER" }));
  } else {
    const staff = (await assigneesOf(tx, workspaceId)).map((person) => ({ ...person, staff: true }));
    // The requester too, who is not among them when a User.
    const requester = staff.some((person) => person.id === requesterId)
      ? null
      : await tx.user.findFirst({
          where: { id: requesterId, deactivatedAt: null, ...access },
          select: { id: true, name: true },
        });
    people = requester ? [...staff, { ...requester, staff: false }] : staff;
  }

  return people
    .filter((person) => person.id !== actorId)
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
