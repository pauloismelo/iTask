// No "server-only" here: tests import this module.
// A person's own choices. Row-level security keeps each to its owner.
import { z } from "zod";
import { type Actor, recordAudit, type Tx, withActor } from "../db";

const schema = z.strictObject({ email: z.boolean() });

/** On until turned off. */
const read = async (tx: Tx, userId: string) =>
  (await tx.notificationSettings.findUnique({ where: { userId } }))?.email ?? true;

export async function getEmailSetting(actor: Actor) {
  return withActor(actor, (tx) => read(tx, actor.id));
}

export async function setEmailSetting(actor: Actor, input: unknown) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false as const, code: "INVALID_INPUT" as const };
  const { email } = parsed.data;

  return withActor(actor, async (tx) => {
    const before = await read(tx, actor.id);
    if (before !== email) {
      await tx.notificationSettings.upsert({
        where: { userId: actor.id },
        create: { userId: actor.id, email },
        update: { email },
      });
      const { role } = await tx.user.findUniqueOrThrow({ where: { id: actor.id }, select: { role: true } });
      // One entry for each of their companies, or a single one without a company for Administrators.
      const held = role === "ADMIN" ? [] : await tx.workspaceMember.findMany({ where: { userId: actor.id } });
      const companies = held.map((m) => m.workspaceId).sort();
      for (const workspaceId of companies.length ? companies : [undefined]) {
        await recordAudit(tx, actor, {
          action: "user.email_notifications_changed",
          entityType: "user",
          entityId: actor.id,
          workspaceId,
          before: { email: before },
          after: { email },
        });
      }
    }
    return { ok: true as const, data: { email } };
  });
}
