import { timingSafeEqual } from "node:crypto";
import { bostaEnabled } from "@/lib/bosta/client";
import { refreshAllBostaStatuses } from "@/lib/bosta/orders";

/**
 * Bosta status sync, called every 30 minutes by a scheduler:
 *   GET /api/bosta/cron   Authorization: Bearer <BOSTA_CRON_SECRET>
 * (Vercel Cron sends "Bearer <CRON_SECRET>", which is accepted too.)
 * Refreshes sent, not-finished orders (oldest check first) and applies the
 * Bosta → order status mapping. 404 when Bosta or the secret isn't configured.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Orders per run (≈ 6 at a time; each Bosta call has a 12 s timeout). */
const PER_RUN = 150;

function authorized(req: Request): boolean {
  const header = req.headers.get("authorization") ?? "";
  const given = Buffer.from(header.startsWith("Bearer ") ? header.slice(7) : "");
  return [process.env.BOSTA_CRON_SECRET, process.env.CRON_SECRET].some((secret) => {
    if (!secret || secret.length < 16) return false;
    const want = Buffer.from(secret);
    return want.length === given.length && timingSafeEqual(want, given);
  });
}

export async function GET(req: Request) {
  const hasSecret = [process.env.BOSTA_CRON_SECRET, process.env.CRON_SECRET].some((s) => s && s.length >= 16);
  if (!bostaEnabled() || !hasSecret) return new Response("Not found", { status: 404 });
  if (!authorized(req)) return new Response("Unauthorized", { status: 401 });
  const started = Date.now();
  const r = await refreshAllBostaStatuses(PER_RUN);
  console.info(`[bosta] cron: ${r.ok}/${r.total} refreshed, ${r.failed} failed, ${Date.now() - started} ms`);
  return Response.json({ ...r, ms: Date.now() - started });
}
