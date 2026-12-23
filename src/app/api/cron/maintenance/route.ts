import { createHash, timingSafeEqual } from "node:crypto";
import { runMaintenance } from "@/server/db";

export const dynamic = "force-dynamic";

const digest = (value: string) => createHash("sha256").update(value).digest();

// Vercel sends this header with scheduled calls when CRON_SECRET is set on the project.
function isScheduler(authorization: string | null) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return timingSafeEqual(digest(authorization ?? ""), digest(`Bearer ${secret}`));
}

export async function GET(request: Request) {
  if (!isScheduler(request.headers.get("authorization"))) return new Response(null, { status: 401 });

  return Response.json({ ok: true, ...(await runMaintenance()) });
}
