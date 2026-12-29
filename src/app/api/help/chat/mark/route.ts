import { z } from "zod";
import { NotSignedInError, requireActor } from "@/server/actor";
import { markQuestion } from "@/server/assistant/log";
import { assistantEnv } from "@/server/env";

const body = z.object({ id: z.uuid(), useful: z.boolean() });

export async function POST(request: Request) {
  if (!assistantEnv()) return new Response(null, { status: 404 });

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
  if (!parsed.success) return new Response(null, { status: 400 });

  await markQuestion(actor, parsed.data.id, parsed.data.useful);
  return new Response(null, { status: 204 });
}
