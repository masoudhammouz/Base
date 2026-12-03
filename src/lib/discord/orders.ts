import "server-only";
import { desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { STATUS_COLORS, STATUS_LABELS, TRANSITIONS, type OrderStatus } from "@/lib/orders";
import { changeStatusForOrders, type BulkResult } from "@/lib/order-status-bulk";
import { BOSTA_ERR_LOCATION, BOSTA_ERR_UNSAVED } from "@/lib/bosta/orders";
import { getSettings } from "@/lib/settings";
import { siteUrl } from "@/lib/site-url";
import { postChannelMessage, type MessageBody } from "./api";
import { notifyConfig } from "./config";
import { ago, b, COLOR, cut, esc } from "./text";

/* ───────────────────────── Order message (embed + buttons) ───────────────────────── */

const statusText = (s: OrderStatus) => b(...STATUS_LABELS[s]);

const STATUS_EMOJI: Record<OrderStatus, string> = {
  pending: "🆕",
  confirmed: "✅",
  processing: "📦",
  shipped: "🚚",
  delivered: "🎉",
  cancelled: "❌",
  returned: "↩️",
};

/** Statuses that change stock back: always asked twice. */
export const NEEDS_CONFIRM: OrderStatus[] = ["cancelled", "returned"];

export const adminOrderUrl = (id: number) => {
  const base = siteUrl();
  return /^https?:\/\//.test(base) ? `${base}/ar/admin/orders/${id}` : null;
};

/** Friendly text for an automatic Bosta send that failed (same cases as the order page). */
export function bostaWarning(err: string | null | undefined): string | null {
  if (!err) return null;
  if (err === BOSTA_ERR_LOCATION)
    return b("ما في منطقة بوسطة مربوطة بهاي المدينة/المنطقة — اربطها من الأدمن ثم أعد الإرسال من صفحة الطلب", "No Bosta area is linked to this city/area — link it in admin, then retry from the order page");
  if (err.startsWith(BOSTA_ERR_UNSAVED)) return b("انبعت لبوسطة بس ما انحفظ الرد — لا تعيد الإرسال، افحص لوحة بوسطة", "Sent to Bosta but the answer wasn't saved — don't resend, check Bosta's panel");
  if (err.startsWith("no_answer")) return b("بوسطة ما ردّت — افحص لوحة بوسطة قبل إعادة الإرسال", "Bosta didn't answer — check Bosta's panel before retrying");
  return `${b("بوسطة رفضت الإرسال", "Bosta refused the order")}: ${esc(cut(err, 300))}`;
}

export type LastChange = { status: OrderStatus; by: string; at: Date; result?: BulkResult };

type OrderRow = typeof schema.orders.$inferSelect & { items: (typeof schema.orderItems.$inferSelect)[] };

async function loadOrder(id: number): Promise<OrderRow | null> {
  const o = await db.query.orders.findFirst({ where: eq(schema.orders.id, id), with: { items: { orderBy: (i, { asc }) => [asc(i.id)] } } });
  return o ?? null;
}

/** Buttons for the current status: ✅ Confirm, ❌ Cancel, "Other status" menu, admin link. */
function orderComponents(o: Pick<OrderRow, "id" | "status">): unknown[] {
  const next = TRANSITIONS[o.status];
  const row1: unknown[] = [];
  if (next.includes("confirmed")) row1.push({ type: 2, style: 3, label: b("تأكيد", "Confirm"), emoji: { name: "✅" }, custom_id: `ord:do:${o.id}:confirmed` });
  if (next.includes("cancelled")) row1.push({ type: 2, style: 4, label: b("إلغاء", "Cancel"), emoji: { name: "❌" }, custom_id: `ord:ask:${o.id}:cancelled` });
  const url = adminOrderUrl(o.id);
  if (url) row1.push({ type: 2, style: 5, label: b("فتح بالأدمن", "Open in admin"), url });
  const rows: unknown[] = [];
  if (row1.length) rows.push({ type: 1, components: row1 });
  const others = next.filter((s) => s !== "confirmed" && s !== "cancelled");
  if (others.length) {
    rows.push({
      type: 1,
      components: [
        {
          type: 3,
          custom_id: `ord:set:${o.id}`,
          placeholder: b("حالة أخرى…", "Other status…"),
          options: others.map((s) => ({ label: cut(statusText(s), 100), value: s, emoji: { name: STATUS_EMOJI[s] } })),
        },
      ],
    });
  }
  return rows;
}

/** The order as a Discord message. */
export async function orderMessage(orderOrId: number | OrderRow, opts: { title?: string; last?: LastChange; notice?: string } = {}): Promise<MessageBody | null> {
  const o = typeof orderOrId === "number" ? await loadOrder(orderOrId) : orderOrId;
  if (!o) return null;
  const s = await getSettings();
  const cur = s.currencyCode;

  const items = o.items
    .map((i) => `• ${esc(i.productNameAr)}${i.variantLabelAr ? ` — ${esc(i.variantLabelAr)}` : ""} ×${i.quantity}`)
    .join("\n");
  const address = [o.city, o.area, o.address].map((v) => v?.trim()).filter(Boolean).join(" – ");
  const fields: { name: string; value: string; inline?: boolean }[] = [
    { name: b("الزبون", "Customer"), value: cut(esc(o.customerName), 1024) || "—", inline: true },
    { name: b("الجوال", "Phone"), value: cut(esc([o.phone, o.altPhone].filter(Boolean).join(" / ")), 1024) || "—", inline: true },
    { name: b("العنوان", "Address"), value: cut(esc(address), 1024) || "—" },
    { name: b("الأصناف", "Items"), value: cut(items, 1024) || "—" },
    {
      name: b("المجموع مع التوصيل", "Total incl. delivery"),
      value: `**${o.total} ${cur}**  (${b("توصيل", "delivery")} ${o.shippingFee}${Number(o.discount) > 0 ? ` · ${b("خصم", "discount")} ${o.discount}` : ""})`,
      inline: true,
    },
    { name: b("الحالة", "Status"), value: `${STATUS_EMOJI[o.status]} ${statusText(o.status)}`, inline: true },
  ];
  if (o.customerNote) fields.push({ name: b("ملاحظة الزبون", "Customer note"), value: cut(esc(o.customerNote), 1024) });
  if (o.bostaOrderId || o.bostaStatus) fields.push({ name: "Bosta", value: cut(esc(`${o.bostaStatus ?? "—"}${o.bostaSequence ? ` · #${o.bostaSequence}` : ""}`), 1024), inline: true });
  const warn = !o.bostaOrderId ? bostaWarning(o.bostaError) : null;
  if (warn) fields.push({ name: `⚠️ ${b("تنبيه بوسطة", "Bosta warning")}`, value: cut(warn, 1024) });
  if (opts.last) {
    const r = opts.last.result;
    const line =
      r && r.outcome !== "done"
        ? `⚠️ ${b("ما تغيّرت", "Not changed")}: ${skipReason(r)}`
        : `${STATUS_EMOJI[opts.last.status]} ${statusText(opts.last.status)}`;
    fields.push({ name: b("آخر تغيير (ديسكورد)", "Last change (Discord)"), value: cut(`${line}\n${b("بواسطة", "by")} ${esc(opts.last.by)} ${ago(opts.last.at)}`, 1024) });
  }

  const url = adminOrderUrl(o.id);
  return {
    content: opts.notice ? cut(opts.notice, 2000) : "",
    embeds: [
      {
        title: cut(`${opts.title ?? b("طلب", "Order")} #${o.orderNumber}`, 256),
        ...(url ? { url } : {}),
        color: COLOR[STATUS_COLORS[o.status]],
        fields,
        footer: { text: `${b("المصدر", "Source")}: ${o.source}` },
        timestamp: o.createdAt.toISOString(),
      },
    ],
    components: orderComponents(o),
  };
}

/** Why a change didn't happen, for one BulkResult. */
export function skipReason(r: BulkResult): string {
  switch (r.reason) {
    case "not_found":
      return b("الطلب مش موجود", "order not found");
    case "same":
      return b("هو أصلاً بهاي الحالة", "already in that status");
    case "transition":
      return r.from ? `${b("مش مسموح من", "not allowed from")} ${statusText(r.from)}` : b("مش مسموح", "not allowed");
    default:
      return b("صار خطأ، جرّب كمان مرة", "something went wrong, try again");
  }
}

/* ───────────────────────── Notifications (channel) ───────────────────────── */

/** New order → channel. Called after the response (after()); never throws. */
export async function discordNotifyNewOrder(orderId: number): Promise<void> {
  const cfg = notifyConfig();
  if (!cfg) return;
  try {
    const msg = await orderMessage(orderId, { title: `🛒 ${b("طلب جديد", "New order")}` });
    if (msg) await postChannelMessage(cfg.channelId, msg);
  } catch (e) {
    console.error(`[discord] new-order notification for order ${orderId} failed:`, (e as Error).message);
  }
}

/** Bosta statuses that mean the delivery didn't go through (matched case-insensitively, in the raw Bosta status). */
const BOSTA_PROBLEM_WORDS = ["fail", "reject", "refus", "postpon", "return", "cancel", "undeliver", "not deliver", "no answer", "not answer", "فشل", "رفض", "مرفوض", "تأجيل", "مؤجل", "مرتجع", "راجع", "إرجاع", "ارجاع", "لا يرد", "ملغي", "إلغاء", "لم يتم"];
/** Bosta statuses that mean delivered (also when the status isn't mapped in admin → Bosta). */
const BOSTA_DELIVERED_WORDS = ["delivered", "تم التسليم", "تم التوصيل"];

/**
 * After a Bosta status refresh: notify when the order reached delivered/returned
 * or the new Bosta status looks like a failed delivery. Only when the Bosta status
 * actually changed, so the 30-minute sync never repeats a message. Never throws.
 */
export async function discordNotifyBostaChange(orderId: number, prevRaw: string | null, newRaw: string, moved: OrderStatus[]): Promise<void> {
  const cfg = notifyConfig();
  if (!cfg) return;
  if ((prevRaw ?? "").trim() === newRaw.trim()) return;
  const lower = newRaw.toLowerCase();
  const problem = BOSTA_PROBLEM_WORDS.some((w) => lower.includes(w));
  const delivered = moved.includes("delivered") || (!problem && BOSTA_DELIVERED_WORDS.some((w) => lower.includes(w)));
  if (!delivered && !problem && !moved.includes("returned")) return;
  try {
    const head = delivered
      ? `🎉 ${b("بوسطة: تم التسليم", "Bosta: delivered")}`
      : moved.includes("returned")
        ? `↩️ ${b("بوسطة: مرتجع", "Bosta: returned")}`
        : `⚠️ ${b("بوسطة: مشكلة بالتوصيل", "Bosta: delivery problem")}`;
    const msg = await orderMessage(orderId, { title: head, notice: `${head} — «${esc(cut(newRaw, 120))}»` });
    if (msg) await postChannelMessage(cfg.channelId, msg);
  } catch (e) {
    console.error(`[discord] Bosta notification for order ${orderId} failed:`, (e as Error).message);
  }
}

/* ───────────────────────── Actions from Discord ───────────────────────── */

/** One status change from a button/menu: the shared admin path, logged as "Discord". */
export async function discordSetStatus(orderId: number, to: OrderStatus, actor: string): Promise<MessageBody> {
  const [result] = await changeStatusForOrders([orderId], to, { via: { source: "discord", actor } });
  const msg = await orderMessage(orderId, { last: { status: to, by: actor, at: new Date(), result } });
  return msg ?? { content: b("الطلب مش موجود", "Order not found"), embeds: [], components: [] };
}

export async function orderIdByNumber(orderNumber: number): Promise<number | null> {
  const [row] = await db.select({ id: schema.orders.id }).from(schema.orders).where(eq(schema.orders.orderNumber, orderNumber)).limit(1);
  return row?.id ?? null;
}

/** /orders: new (pending) orders, newest first, with a menu to open one. */
export async function pendingOrdersMessage(): Promise<MessageBody> {
  const o = schema.orders;
  const rows = await db
    .select({ id: o.id, orderNumber: o.orderNumber, name: o.customerName, total: o.total, createdAt: o.createdAt })
    .from(o)
    .where(eq(o.status, "pending"))
    .orderBy(desc(o.createdAt))
    .limit(25);
  if (!rows.length) return { content: `✨ ${b("ما في طلبات جديدة", "No new orders")}`, embeds: [], components: [] };
  const cur = (await getSettings()).currencyCode;
  const lines = rows.map((r) => `**#${r.orderNumber}** · ${esc(cut(r.name, 40))} · ${r.total} ${cur} · ${ago(r.createdAt)}`);
  return {
    content: "",
    embeds: [{ title: `🆕 ${b("طلبات جديدة", "New orders")} (${rows.length}${rows.length === 25 ? "+" : ""})`, description: cut(lines.join("\n"), 4096), color: COLOR.amber }],
    components: [
      {
        type: 1,
        components: [
          {
            type: 3,
            custom_id: "ord:open",
            placeholder: b("افتح طلب…", "Open an order…"),
            options: rows.map((r) => ({ label: cut(`#${r.orderNumber} · ${r.name}`, 100), value: String(r.id), description: cut(`${r.total} ${cur}`, 100) })),
          },
        ],
      },
    ],
  };
}

/** /confirm: max orders per command (each may wait up to 12 s for Bosta). */
export const CONFIRM_MAX = 10;
/** Stop starting new orders after this long, so the reply always gets sent. */
const CONFIRM_BUDGET_MS = 200_000;

/** /confirm 100245 100246 …: the shared bulk path, one order at a time, with a line per order. */
export async function discordBulkConfirm(raw: string, actor: string): Promise<MessageBody> {
  const numbers = [...new Set((raw.match(/\d{1,12}/g) ?? []).map(Number).filter((n) => n > 0))];
  if (!numbers.length) return { content: b("اكتب أرقام الطلبات مفصولة بمسافات، مثل: 100245 100246", "Type order numbers separated by spaces, e.g. 100245 100246") };
  const extra = numbers.slice(CONFIRM_MAX);
  const wanted = numbers.slice(0, CONFIRM_MAX);

  const o = schema.orders;
  const rows = await db.select({ id: o.id, orderNumber: o.orderNumber }).from(o).where(inArray(o.orderNumber, wanted));
  const idByNumber = new Map(rows.map((r) => [r.orderNumber, r.id]));

  const started = Date.now();
  const lines: string[] = [];
  let done = 0;
  for (const n of wanted) {
    const id = idByNumber.get(n);
    if (!id) {
      lines.push(`❓ #${n} — ${b("مش موجود", "not found")}`);
      continue;
    }
    if (Date.now() - started > CONFIRM_BUDGET_MS) {
      lines.push(`⏸️ #${n} — ${b("ما وصلناله (الوقت)، أعد الأمر", "not reached (time limit), run again")}`);
      continue;
    }
    const [r] = await changeStatusForOrders([id], "confirmed", { via: { source: "discord", actor } });
    if (r.outcome === "done") {
      done++;
      const w = bostaWarning(r.bostaError);
      lines.push(w ? `⚠️ #${n} — ${b("تأكد", "confirmed")}; ${w}` : `✅ #${n} — ${b("تأكد", "confirmed")}`);
    } else if (r.outcome === "skipped") lines.push(`⏭️ #${n} — ${skipReason(r)}`);
    else lines.push(`❌ #${n} — ${skipReason(r)}`);
  }
  if (extra.length) lines.push(`⏭️ ${b(`أكثر من ${CONFIRM_MAX}، ما انعملوا`, `more than ${CONFIRM_MAX}, not done`)}: ${extra.map((n) => `#${n}`).join(" ")}`);
  return {
    content: "",
    embeds: [
      {
        title: `✅ ${b("تأكيد جماعي", "Bulk confirm")}: ${done}/${wanted.length}`,
        description: cut(lines.join("\n"), 4096),
        color: done === wanted.length ? COLOR.green : COLOR.amber,
        footer: { text: `${b("بواسطة", "by")} ${actor}`.slice(0, 2048) },
      },
    ],
    components: [],
  };
}
