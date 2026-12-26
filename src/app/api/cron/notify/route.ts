import { sendNotificationEmails } from "@/server/notifications/emails";
import { isScheduler } from "@/server/scheduler";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Asked every few minutes by the scheduled job. The answer counts, and names nobody.
export async function GET(request: Request) {
  if (!isScheduler(request)) return new Response(null, { status: 401 });

  return Response.json({ ok: true, ...(await sendNotificationEmails()) });
}
