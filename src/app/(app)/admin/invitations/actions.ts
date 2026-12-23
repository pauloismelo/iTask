"use server";

import { asActor } from "@/server/actions";
import { createInvitation, resendInvitation, revokeInvitation } from "@/server/invitations/service";

export async function createInvitationAction(input: { email: string; role: string; workspaceIds: string[] }) {
  return asActor((actor) => createInvitation(actor, input));
}

export async function resendInvitationAction(id: string) {
  return asActor((actor) => resendInvitation(actor, String(id)));
}

export async function revokeInvitationAction(id: string) {
  return asActor((actor) => revokeInvitation(actor, String(id)));
}
