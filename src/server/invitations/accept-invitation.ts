// Copy to src/server/invitations/accept-invitation.ts.
import { createHash, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { authDb, type RequestMeta } from "../db";

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export class InvitationError extends Error {}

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
    await tx.auditEvent.createMany({
      data: [
        {
          actorType: "USER",
          actorId: userId,
          action: "invitation.accepted",
          entityType: "invitation",
          entityId: invitation.id,
          after: { userId, email: invitation.email, role: invitation.role, workspaceIds },
          metadata: { privacyNoticeVersion: input.privacyNoticeVersion },
          ...meta,
        },
      ],
    });
    return { userId, email: invitation.email };
  });
}
