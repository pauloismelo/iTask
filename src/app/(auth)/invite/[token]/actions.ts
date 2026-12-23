"use server";

import { acceptFromLink } from "@/server/invitations/accept-from-link";

export async function acceptInvitationAction(input: { token: string; name: string; password: string }) {
  return acceptFromLink(input);
}
