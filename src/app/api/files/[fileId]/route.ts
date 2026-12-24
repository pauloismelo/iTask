import { NotSignedInError, requireActor } from "@/server/actor";
import { AccessDeniedError } from "@/server/errors";
import { downloadFile } from "@/server/files/service";

/** The address of a file. Permission is checked on every visit, then storage sends the bytes. */
export async function GET(_request: Request, context: RouteContext<"/api/files/[fileId]">) {
  const { fileId } = await context.params;
  try {
    const { url } = await downloadFile(await requireActor(), fileId);
    // The link is a secret for a few minutes: not kept, and not passed on.
    const headers = { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
    return new Response(null, { status: 302, headers });
  } catch (error) {
    if (error instanceof NotSignedInError) return new Response(null, { status: 401 });
    if (error instanceof AccessDeniedError) return new Response(null, { status: 404 });
    throw error;
  }
}
