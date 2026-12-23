"use server";

import { refresh } from "next/cache";
import { NotSignedInError, requireActor } from "@/server/actor";
import type { Actor } from "@/server/db";
import { AccessDeniedError } from "@/server/errors";
import { createInvitation, resendInvitation, revokeInvitation } from "@/server/invitations/service";

// The services validate the input and check the permission.
async function asActor<T>(work: (actor: Actor) => Promise<T>) {
  try {
    const result = await work(await requireActor());
    refresh();
    return result;
  } catch (error) {
    if (error instanceof NotSignedInError) return { ok: false, code: "SIGNED_OUT" } as const;
    if (error instanceof AccessDeniedError) return { ok: false, code: "FORBIDDEN" } as const;
    throw error;
  }
}

export async function createInvitationAction(input: { email: string; role: string; workspaceIds: string[] }) {
  return asActor((actor) => createInvitation(actor, input));
}

export async function resendInvitationAction(id: string) {
  return asActor((actor) => resendInvitation(actor, String(id)));
}

export async function revokeInvitationAction(id: string) {
  return asActor((actor) => revokeInvitation(actor, String(id)));
}
