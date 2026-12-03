import "server-only";
import { after } from "next/server";
import { schema } from "@/db";
import type { OrderStatus } from "@/lib/orders";
import { editOriginal, type DiscordFile, type MessageBody } from "./api";
import type { interactionsConfig } from "./config";
import { discordBulkConfirm, discordSetStatus, NEEDS_CONFIRM, orderIdByNumber, orderMessage, pendingOrdersMessage } from "./orders";
import { actorLabel, b, EPHEMERAL, type DiscordUser } from "./text";

/* Discord interaction / response types (only what we use). */
const T = { PING: 1, COMMAND: 2, COMPONENT: 3, AUTOCOMPLETE: 4, MODAL_SUBMIT: 5 } as const;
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

type Cfg = NonNullable<ReturnType<typeof interactionsConfig>>;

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

const optionValue = (i: Interaction, name: string) => i.data?.options?.find((o) => o.name === name)?.value;

/** Entry point after the signature check. Returns the immediate response to Discord. */
export async function handleInteraction(i: Interaction, cfg: Cfg): Promise<Response> {
  if (i.type === T.PING) return json({ type: R.PONG });

  // Only our server (when set) and only listed admins. Everyone else gets a short "no".
  const user = i.member?.user ?? i.user;
  if (cfg.guildId && i.guild_id !== cfg.guildId) return say(b("غير مسموح هون", "Not allowed here"));
  if (!user?.id || !cfg.adminIds.has(user.id)) {
    console.warn(`[discord] interaction from a user not in DISCORD_ADMIN_USER_IDS (${user?.id ?? "?"}) ignored`);
    return say(b("غير مسموح", "Not allowed"));
  }
  const actor = actorLabel(user);

  if (i.type === T.COMMAND) {
    const name = i.data?.name ?? "";
    if (name === "order") {
      const n = Number(optionValue(i, "number"));
      return deferThen(
        i,
        R.DEFER_MESSAGE,
        async () => {
          const id = Number.isSafeInteger(n) && n > 0 ? await orderIdByNumber(n) : null;
          const msg = id ? await orderMessage(id) : null;
          return msg ?? { content: `❓ ${b("الطلب مش موجود", "Order not found")}: #${String(n).slice(0, 15)}` };
        },
        { ephemeral: true },
      );
    }
    if (name === "orders") return deferThen(i, R.DEFER_MESSAGE, () => pendingOrdersMessage(), { ephemeral: true });
    if (name === "confirm") {
      const raw = String(optionValue(i, "numbers") ?? "").slice(0, 300);
      return deferThen(i, R.DEFER_MESSAGE, () => discordBulkConfirm(raw, actor), { ephemeral: true });
    }
    return say(b("أمر غير معروف", "Unknown command"));
  }

  if (i.type === T.COMPONENT || i.type === T.MODAL_SUBMIT) {
    const id = i.data?.custom_id ?? "";
    if (id.startsWith("ord:")) return orderComponent(i, id, actor);
    return say(b("هالزر قديم، جرّب من جديد", "This button is outdated, try again"));
  }

  return say(b("نوع طلب غير مدعوم", "Unsupported interaction"));
}

const isStatus = (v: string): v is OrderStatus => (schema.orderStatus.enumValues as readonly string[]).includes(v);

/**
 * Order buttons / menus:
 *   ord:do:<id>:<status>   change now (Confirm, or "yes" after a confirmation)
 *   ord:ask:<id>:<status>  ask "are you sure?" first (cancel / returned)
 *   ord:set:<id>           "Other status" menu (value = status)
 *   ord:back:<id>          back from the "are you sure?" step
 *   ord:open               /orders menu (value = order id)
 */
function orderComponent(i: Interaction, customId: string, actor: string): Response {
  const [, action, idPart, statusPart] = customId.split(":");
  if (action === "open") {
    const id = Number(i.data?.values?.[0]);
    return deferThen(i, R.DEFER_UPDATE, async () => (Number.isSafeInteger(id) && (await orderMessage(id))) || { content: b("الطلب مش موجود", "Order not found"), embeds: [], components: [] });
  }

  const orderId = Number(idPart);
  if (!Number.isSafeInteger(orderId) || orderId <= 0) return say(b("طلب غير صحيح", "Invalid request"));
  const target = action === "set" ? (i.data?.values?.[0] ?? "") : (statusPart ?? "");

  if (action === "back") return deferThen(i, R.DEFER_UPDATE, async () => (await orderMessage(orderId)) ?? { content: b("الطلب مش موجود", "Order not found") });
  if (!isStatus(target)) return say(b("حالة غير صحيحة", "Invalid status"));

  // Cancel / returned put stock back: ask first, on the same message (keeps the order details).
  if (action === "ask" || (action === "set" && NEEDS_CONFIRM.includes(target))) {
    const label = target === "cancelled" ? b("نعم، إلغاء الطلب", "Yes, cancel the order") : b("نعم، مرتجع", "Yes, mark returned");
    return json({
      type: R.UPDATE,
      data: {
        content: `⚠️ ${b("متأكد؟ رح ترجع الكميات للمخزون.", "Are you sure? The items go back to stock.")}`,
        components: [
          {
            type: 1,
            components: [
              { type: 2, style: 4, label, custom_id: `ord:do:${orderId}:${target}` },
              { type: 2, style: 2, label: b("رجوع", "Back"), custom_id: `ord:back:${orderId}` },
            ],
          },
        ],
        allowed_mentions: { parse: [] },
      },
    });
  }

  if (action === "do" || action === "set") return deferThen(i, R.DEFER_UPDATE, () => discordSetStatus(orderId, target, actor));
  return say(b("هالزر قديم، جرّب من جديد", "This button is outdated, try again"));
}
