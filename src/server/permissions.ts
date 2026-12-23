// No "server-only" here: tests import this module.
import type { Actor, Tx } from "./db";
import { AccessDeniedError } from "./errors";

/** Call inside withActor(), before reading or changing. The role is read in the same transaction. */
export async function assertAdmin(tx: Tx, actor: Actor, entityType: string) {
  const person = await tx.user.findUnique({ where: { id: actor.id }, select: { role: true, deactivatedAt: true } });
  if (!person || person.deactivatedAt || person.role !== "ADMIN") {
    throw new AccessDeniedError({ code: "FORBIDDEN", entityType });
  }
}
