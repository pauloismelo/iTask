// No "server-only" here: tests import this module.
import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";
import { type Actor, type RequestMeta, withActor } from "./db";
import { AccessDeniedError } from "./errors";

/** No session, or the person behind it can no longer use ITask. Pages redirect to sign-in; APIs answer 401. */
export class NotSignedInError extends Error {
  constructor() {
    super("Not signed in");
    this.name = "NotSignedInError";
  }
}

export function requestMeta(requestHeaders: Headers): RequestMeta {
  return {
    ip: requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim(),
    userAgent: requestHeaders.get("user-agent")?.slice(0, 500),
    requestId: requestHeaders.get("x-vercel-id") ?? crypto.randomUUID(),
  };
}

/**
 * The signed-in person. The session only says who: role and status are read from the database each time.
 * Ordinary use pushes the session's expiry forward; `keepExpiry` is for requests the person did not make.
 */
export async function requireActor({ keepExpiry = false } = {}) {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders, query: { disableRefresh: keepExpiry } });
  if (!session) throw new NotSignedInError();

  const actor: Actor = { id: session.user.id, meta: requestMeta(requestHeaders) };
  const person = await withActor(actor, (tx) =>
    tx.user.findUnique({
      where: { id: actor.id },
      select: { name: true, email: true, role: true, deactivatedAt: true },
    }),
  );
  if (!person || person.deactivatedAt) throw new NotSignedInError();

  const { name, email, role } = person;
  return { ...actor, name, email, role };
}

/** For pages: sends anyone who is not signed in to sign-in. Layout and page share one lookup per request. */
export const requirePageActor = cache(async () => {
  try {
    // A page is also drawn again on its own, after other people's changes. Use of the session is
    // counted where the person acts: in actions, and in the report of each page they open.
    return await requireActor({ keepExpiry: true });
  } catch (error) {
    if (error instanceof NotSignedInError) redirect("/sign-in");
    throw error;
  }
});

/** For Administrator pages: anyone else gets a 403, and the attempt is recorded. */
export async function requirePageAdmin() {
  await requirePageActor();
  return requireAdmin().catch((error: unknown) => {
    if (error instanceof AccessDeniedError) forbidden();
    throw error;
  });
}

export async function requireAdmin() {
  const actor = await requireActor();
  if (actor.role !== "ADMIN") {
    await withActor(actor, async () => {
      throw new AccessDeniedError({ code: "FORBIDDEN", entityType: "administration" });
    });
  }
  return actor;
}
