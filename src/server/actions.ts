// No "server-only" here: tests import this module.
import { refresh } from "next/cache";
import { NotSignedInError, requireActor } from "./actor";
import type { Actor } from "./db";
import { AccessDeniedError } from "./errors";

function refused(error: unknown) {
  if (error instanceof NotSignedInError) return { ok: false, code: "SIGNED_OUT" } as const;
  if (error instanceof AccessDeniedError) return { ok: false, code: "FORBIDDEN" } as const;
  throw error;
}

/** Runs a Server Action for the signed-in person. The service validates the input and checks the permission. */
export async function asActor<T>(work: (actor: Actor) => Promise<T>) {
  try {
    const result = await work(await requireActor());
    refresh();
    return result;
  } catch (error) {
    return refused(error);
  }
}

/** The same for an action that changes nothing on screen, so the page is not drawn again. */
export async function askActor<T>(work: (actor: Actor) => Promise<T>) {
  try {
    return await work(await requireActor());
  } catch (error) {
    return refused(error);
  }
}
