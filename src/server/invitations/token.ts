// No "server-only" here: tests and the seed script import this module.
import { createHash, randomBytes } from "node:crypto";

export const INVITATION_DAYS = 7;

/** Only the hash is stored. The token itself exists in the link and nowhere else. */
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function newInvitationToken() {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITATION_DAYS * 86_400_000);
  return { token, tokenHash: hashToken(token), expiresAt };
}

export const invitationLink = (baseUrl: string, token: string) => new URL(`/invite/${token}`, baseUrl).toString();
