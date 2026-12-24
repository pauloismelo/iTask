import { z } from "zod";
import { NotSignedInError, requireActor } from "@/server/actor";
import { boardStamp, ticketIsOpen } from "@/server/boards/changes";

const id = z.string().max(100);

/**
 * Whether anything changed on a board: an open screen asks every few seconds and compares. With
 * `ticket`, also whether the panel that is open still has something to show.
 */
export async function GET(request: Request, context: RouteContext<"/api/boards/[boardId]/changes">) {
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
  const asked = id.safeParse(new URL(request.url).searchParams.get("ticket"));
  const open = asked.success ? await ticketIsOpen(actor, boardId.data!, asked.data) : undefined;
  return Response.json({ stamp, open }, { headers: { "Cache-Control": "no-store" } });
}
