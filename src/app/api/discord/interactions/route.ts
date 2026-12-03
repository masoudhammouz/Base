import { interactionsConfig } from "@/lib/discord/config";
import { verifyDiscordRequest } from "@/lib/discord/verify";
import { handleInteraction, type Interaction } from "@/lib/discord/interactions";

/**
 * Discord HTTP interactions (buttons, menus, slash commands). No bot process:
 * Discord POSTs here and we answer within 3 seconds, deferring longer work.
 *
 * Every request must carry a valid Ed25519 signature for DISCORD_PUBLIC_KEY
 * (otherwise 401, as Discord requires). Only users in DISCORD_ADMIN_USER_IDS can
 * do anything. Without the Discord env vars the endpoint answers 404.
 */

export const dynamic = "force-dynamic";
/** Deferred work (Bosta sends, /import with Claude) runs after the response, up to this long. */
export const maxDuration = 300;

/** Discord interaction payloads are small; anything bigger isn't Discord. */
const MAX_BODY = 512 * 1024;

export async function POST(req: Request) {
  const cfg = interactionsConfig();
  if (!cfg) return new Response("Not found", { status: 404 });

  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_BODY) return new Response("Payload too large", { status: 413 });
  const raw = await req.text();
  if (raw.length > MAX_BODY) return new Response("Payload too large", { status: 413 });

  if (!verifyDiscordRequest(raw, req.headers.get("x-signature-ed25519"), req.headers.get("x-signature-timestamp"), cfg.publicKey)) {
    return new Response("Invalid request signature", { status: 401 });
  }

  let interaction: Interaction;
  try {
    interaction = JSON.parse(raw) as Interaction;
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  if (!interaction || typeof interaction.type !== "number" || interaction.application_id !== cfg.appId) {
    return new Response("Bad request", { status: 400 });
  }
  return handleInteraction(interaction, cfg);
}
