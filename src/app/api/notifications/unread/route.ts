import { NotSignedInError, requireActor } from "@/server/actor";
import { countUnread } from "@/server/notifications/service";

/** The number on the bell. An open page asks every few seconds; it is not a view. */
export async function GET() {
  let actor: Awaited<ReturnType<typeof requireActor>>;
  try {
    // Asked by the page, not by the person: it must not keep them signed in.
    actor = await requireActor({ keepExpiry: true });
  } catch (error) {
    if (error instanceof NotSignedInError) return new Response(null, { status: 401 });
    throw error;
  }
  return Response.json({ unread: await countUnread(actor) }, { headers: { "Cache-Control": "no-store" } });
}
