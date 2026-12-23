import { z } from "zod";
import type { Tx } from "../src/server/db";
import { invitationLink, newInvitationToken } from "../src/server/invitations/token";

/** Returns the link for the first Administrator. Run it in one transaction, with the owner role. */
export async function inviteFirstAdmin(tx: Tx, input: { email: string; baseUrl: string }) {
  const parsed = z.email().safeParse(input.email.trim().toLowerCase());
  if (!parsed.success) throw new Error("FIRST_ADMIN_EMAIL is not a valid email address.");
  const email = parsed.data;

  // Two runs at the same moment must not leave two working links.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('first-admin'))`;
  if (await tx.user.findFirst({ where: { role: "ADMIN", deactivatedAt: null }, select: { id: true } })) {
    throw new Error("An active Administrator already exists. Invite people from ITask.");
  }
  if (await tx.user.findUnique({ where: { email }, select: { id: true } })) {
    throw new Error("That email already has an account.");
  }

  const audit = (action: "invitation.created" | "invitation.revoked", entityId: string) =>
    tx.auditEvent.createMany({
      data: [{ actorType: "SYSTEM", action, entityType: "invitation", entityId, after: { email, role: "ADMIN" } }],
    });

  const earlier = await tx.invitation.findMany({ where: { email, acceptedAt: null, revokedAt: null } });
  for (const { id } of earlier) {
    await tx.invitation.update({ where: { id }, data: { revokedAt: new Date() } });
    await audit("invitation.revoked", id);
  }

  const { token, tokenHash, expiresAt } = newInvitationToken();
  const { id } = await tx.invitation.create({ data: { email, role: "ADMIN", tokenHash, expiresAt } });
  await audit("invitation.created", id);
  return invitationLink(input.baseUrl, token);
}
