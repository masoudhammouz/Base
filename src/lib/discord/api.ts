import "server-only";
import { botToken } from "./config";

/**
 * Small Discord REST client (fetch only, no library). Every message is sent with
 * allowed_mentions: none, so text from customers or supplier files (e.g. "@everyone")
 * can never ping anyone. Errors are thrown as DiscordApiError; callers decide
 * whether to log them (notifications) or show them (interactions).
 */

const API = "https://discord.com/api/v10";
const TIMEOUT_MS = 10_000;

export class DiscordApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "DiscordApiError";
  }
}

export type DiscordFile = { name: string; data: Uint8Array | string; contentType?: string };

/** A message body (content / embeds / components …). Loosely typed on purpose: Discord's JSON. */
export type MessageBody = Record<string, unknown>;

const NO_MENTIONS = { parse: [] as string[] };

function withSafeMentions(body: MessageBody): MessageBody {
  return { ...body, allowed_mentions: NO_MENTIONS };
}

/** JSON body, or multipart when there are files (payload_json + files[n]). */
function encode(body: MessageBody | undefined, files?: DiscordFile[]): { body?: BodyInit; headers: Record<string, string> } {
  if (!body) return { headers: {} };
  const payload = withSafeMentions(body);
  if (!files?.length) return { body: JSON.stringify(payload), headers: { "Content-Type": "application/json" } };
  const form = new FormData();
  form.set(
    "payload_json",
    JSON.stringify({ ...payload, attachments: files.map((f, i) => ({ id: i, filename: f.name })) }),
  );
  files.forEach((f, i) => {
    const bytes = typeof f.data === "string" ? new TextEncoder().encode(f.data) : f.data;
    form.set(`files[${i}]`, new Blob([new Uint8Array(bytes)], { type: f.contentType ?? "application/octet-stream" }), f.name);
  });
  return { body: form, headers: {} };
}

async function call(method: string, path: string, opts: { body?: MessageBody; files?: DiscordFile[]; bot?: boolean } = {}): Promise<unknown> {
  const headers: Record<string, string> = { "User-Agent": "DiscordBot (store-admin, 1.0)" };
  if (opts.bot) {
    const token = botToken();
    if (!token) throw new DiscordApiError(0, "DISCORD_BOT_TOKEN is not set");
    headers.Authorization = `Bot ${token}`;
  }
  // One retry on a rate limit (429) when Discord asks for a short wait.
  for (let attempt = 0; attempt < 2; attempt++) {
    const enc = encode(opts.body, opts.files);
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { ...headers, ...enc.headers },
      body: enc.body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (res.status === 429 && attempt === 0) {
      const j = (await res.json().catch(() => ({}))) as { retry_after?: number };
      const wait = Math.min(5, Math.max(0.2, Number(j.retry_after) || 1));
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    if (!res.ok) {
      const text = (await res.text().catch(() => "")).slice(0, 500);
      throw new DiscordApiError(res.status, `Discord ${method} ${path.split("?")[0].replace(/\/webhooks\/\d+\/[^/]+/, "/webhooks/…")} → ${res.status} ${text}`);
    }
    if (res.status === 204) return null;
    return res.json().catch(() => null);
  }
  throw new DiscordApiError(429, "Discord rate limit");
}

/** Post a message to a channel as the bot. Returns the message id. */
export async function postChannelMessage(channelId: string, body: MessageBody, files?: DiscordFile[]): Promise<string | null> {
  const r = (await call("POST", `/channels/${channelId}/messages`, { body, files, bot: true })) as { id?: string } | null;
  return r?.id ?? null;
}

/** Edit the message an interaction belongs to (the deferred reply, or the message a button sits on). */
export async function editOriginal(appId: string, token: string, body: MessageBody, files?: DiscordFile[]) {
  // Without files, keep existing attachments unless the body says otherwise.
  await call("PATCH", `/webhooks/${appId}/${token}/messages/@original`, { body, files });
}

/** An extra message after the first reply (e.g. the admin links after an import). */
export async function followUp(appId: string, token: string, body: MessageBody, files?: DiscordFile[]) {
  await call("POST", `/webhooks/${appId}/${token}`, { body, files });
}
