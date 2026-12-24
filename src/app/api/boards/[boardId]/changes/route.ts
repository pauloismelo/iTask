import { z } from "zod";
import { NotSignedInError, requireActor } from "@/server/actor";
import { boardStamp } from "@/server/boards/changes";

const id = z.string().max(100);

/** Whether anything changed on a board: an open screen asks every few seconds and compares. */
export async function GET(_request: Request, context: RouteContext<"/api/boards/[boardId]/changes">) {
  let actor: Awaited<ReturnType<typeof requireActor>>;
  try {
    // Asked by the page, not by the person: it must not keep them signed in.
    actor = await requireActor({ keepExpiry: true });
  } catch (error) {
    if (error instanceof NotSignedInError) return new Response(null, { status: 401 });
    throw error;
  }

  const boardId = id.safeParse((await context.params).boardId);
  const stamp = boardId.success ? await boardStamp(actor, boardId.data) : null;
  if (!stamp) return new Response(null, { status: 404 });
  return Response.json({ stamp }, { headers: { "Cache-Control": "no-store" } });
}
