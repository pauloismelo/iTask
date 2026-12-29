import { z } from "zod";
import { NotSignedInError, requireActor } from "@/server/actor";
import { answerQuestion } from "@/server/assistant/service";
import { assistantEnv } from "@/server/env";

/** Seconds. A paid model's time limit and then the free one's. */
export const maxDuration = 120;

// Who is asking, and so which articles answer, comes from the session. The history is the
// browser's word, so it can only speak as the person or the assistant.
const body = z.object({
  question: z.string().trim().min(1).max(500),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }))
    .max(6)
    .default([]),
});

export async function POST(request: Request) {
  const env = assistantEnv();
  if (!env) return new Response(null, { status: 404 });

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

  const result = await answerQuestion(env, actor, parsed.data);
  if (result.ok) return Response.json(result.data);
  return Response.json({ code: result.code }, { status: result.code === "UNAVAILABLE" ? 503 : 429 });
}
