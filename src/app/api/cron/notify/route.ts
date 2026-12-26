import { sendNotificationEmails } from "@/server/notifications/emails";
import { isScheduler } from "@/server/scheduler";
import { sendSlaAlerts } from "@/server/sla/alerts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Asked every few minutes by the scheduled job. The answer counts, and names nobody.
export async function GET(request: Request) {
  if (!isScheduler(request)) return new Response(null, { status: 401 });

  // The alerts first, so that this same check emails them.
  const alerts = await sendSlaAlerts();
  return Response.json({ ok: true, ...alerts, ...(await sendNotificationEmails()) });
}
