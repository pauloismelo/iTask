// No "server-only" here: tests import this module.
import { headers } from "next/headers";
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

function requestMeta(requestHeaders: Headers): RequestMeta {
  return {
    ip: requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim(),
    userAgent: requestHeaders.get("user-agent")?.slice(0, 500),
    requestId: requestHeaders.get("x-vercel-id") ?? crypto.randomUUID(),
  };
}

/** The signed-in person. The session only says who: role and status are read from the database each time. */
export async function requireActor() {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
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

export async function requireAdmin() {
  const actor = await requireActor();
  if (actor.role !== "ADMIN") {
    await withActor(actor, async () => {
      throw new AccessDeniedError({ code: "FORBIDDEN", entityType: "administration" });
    });
  }
  return actor;
}
