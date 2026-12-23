// Copy to src/server/invitations/accept-invitation.ts.
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { authDb, type RequestMeta } from "../db";
import { hashToken } from "./token";

export { hashToken };

export class InvitationError extends Error {}

/** The invited email, if this link can still be used. Expired, used, revoked and invented ones look alike. */
export async function findOpenInvitation(token: string) {
  return authDb.invitation.findFirst({
    where: { tokenHash: hashToken(token), acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
    select: { email: true },
  });
}

/**
 * Creates the person, their password, their company access and the audit entry
 * in one transaction. The conditional update is what makes a link single-use,
 * even when it is submitted twice at the same moment.
 */
export async function acceptInvitation(
  input: { token: string; name: string; password: string; privacyNoticeVersion: string },
  meta: RequestMeta,
) {
  const password = await hashPassword(input.password);
  const tokenHash = hashToken(input.token);

  return authDb.$transaction(async (tx) => {
    const now = new Date();
    const claimed = await tx.invitation.updateMany({
      where: { tokenHash, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
      data: { acceptedAt: now },
    });
    if (claimed.count !== 1) throw new InvitationError("Invitation is invalid or expired");

    const invitation = await tx.invitation.findUniqueOrThrow({
      where: { tokenHash },
      include: { workspaces: true },
    });
    const userId = randomUUID();
    await tx.user.create({
      data: {
        id: userId,
        name: input.name,
        email: invitation.email,
        emailVerified: true, // the link was delivered to this address
        role: invitation.role,
      },
    });
    await tx.account.create({
      data: { id: randomUUID(), accountId: userId, providerId: "credential", userId, password },
    });
    const workspaceIds = invitation.workspaces.map((w) => w.workspaceId);
    await tx.workspaceMember.createMany({
      data: workspaceIds.map((workspaceId) => ({ workspaceId, userId })),
    });
    // One entry per company; an Administrator, who has none, gets a single one.
    await tx.auditEvent.createMany({
      data: (workspaceIds.length ? workspaceIds : [null]).map((workspaceId) => ({
        actorType: "USER" as const,
        actorId: userId,
        action: "invitation.accepted",
        entityType: "invitation",
        entityId: invitation.id,
        workspaceId,
        after: { userId, email: invitation.email, role: invitation.role },
        metadata: { privacyNoticeVersion: input.privacyNoticeVersion },
        ...meta,
      })),
    });
    return { userId, email: invitation.email };
  });
}
