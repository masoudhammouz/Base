import "server-only";
import { after } from "next/server";
import { editOriginal, type DiscordFile, type MessageBody } from "./api";
import { b, EPHEMERAL, type DiscordUser } from "./text";

/* Discord interaction / response types (only what we use). */
export const R = { PONG: 1, MESSAGE: 4, DEFER_MESSAGE: 5, DEFER_UPDATE: 6, UPDATE: 7, MODAL: 9 } as const;

export type Attachment = { id: string; filename: string; size: number; url: string; content_type?: string };

export type Interaction = {
  type: number;
  id: string;
  token: string;
  application_id: string;
  guild_id?: string;
  channel_id?: string;
  member?: { user?: DiscordUser };
  user?: DiscordUser;
  data?: {
    name?: string;
    custom_id?: string;
    component_type?: number;
    values?: string[];
    options?: { name: string; type: number; value?: string | number | boolean }[];
    resolved?: { attachments?: Record<string, Attachment> };
    /** Modal submit: rows of text inputs. */
    components?: { components?: { custom_id: string; value?: string }[] }[];
  };
  message?: { id: string };
};

/** A reply, optionally with files (sent as multipart). */
export type Reply = { body: MessageBody; files?: DiscordFile[] };

export const json = (v: unknown) => Response.json(v);
export const say = (content: string, ephemeral = true) => json({ type: R.MESSAGE, data: { content, flags: ephemeral ? EPHEMERAL : 0, allowed_mentions: { parse: [] } } });

/**
 * Answer within Discord's 3 seconds with a "thinking…" / "updating…" state,
 * then do the work after the response (after(): the function keeps running
 * up to maxDuration) and replace the message with the result.
 */
export function deferThen(i: Interaction, type: typeof R.DEFER_MESSAGE | typeof R.DEFER_UPDATE, work: () => Promise<Reply | MessageBody>, opts: { ephemeral?: boolean } = {}) {
  after(async () => {
    try {
      const out = await work();
      const reply: Reply = "body" in out && typeof out.body === "object" ? (out as Reply) : { body: out as MessageBody };
      await editOriginal(i.application_id, i.token, reply.body, reply.files);
    } catch (e) {
      console.error(`[discord] interaction ${i.data?.name ?? i.data?.custom_id ?? i.type} failed:`, e);
      await editOriginal(i.application_id, i.token, { content: `⚠️ ${b("صار خطأ، جرّب كمان مرة", "Something went wrong, try again")}` }).catch(() => {});
    }
  });
  return json({ type, data: type === R.DEFER_MESSAGE && opts.ephemeral ? { flags: EPHEMERAL } : undefined });
}

