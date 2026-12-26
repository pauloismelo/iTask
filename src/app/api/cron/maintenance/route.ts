import { runMaintenance } from "@/server/db";
import { isScheduler } from "@/server/scheduler";

export const dynamic = "force-dynamic";

// Vercel sends the secret with scheduled calls when CRON_SECRET is set on the project.
export async function GET(request: Request) {
  if (!isScheduler(request)) return new Response(null, { status: 401 });

  return Response.json({ ok: true, ...(await runMaintenance()) });
}
