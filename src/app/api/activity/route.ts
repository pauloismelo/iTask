import { after } from "next/server";
import { z } from "zod";
import { cleanPath } from "@/server/activity/path";
import { recordView } from "@/server/activity/service";
import { NotSignedInError, requireActor } from "@/server/actor";

// Only the path is read. Who is asking comes from the session, and the company from the path.
const body = z.object({ path: z.string() });

export async function POST(request: Request) {
  let actor: Awaited<ReturnType<typeof requireActor>>;
  try {
    actor = await requireActor();
  } catch (error) {
    if (error instanceof NotSignedInError) return new Response(null, { status: 401 });
    throw error;
  }

  // Another site can post plain text with the person's cookie, but not JSON.
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return new Response(null, { status: 400 });
  }
  const parsed = body.safeParse(await request.json().catch(() => null));
  const path = parsed.success ? cleanPath(parsed.data.path) : null;
  if (!path) return new Response(null, { status: 400 });

  after(() => recordView(actor, path));
  return new Response(null, { status: 204 });
}
