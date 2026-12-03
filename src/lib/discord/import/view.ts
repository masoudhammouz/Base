import "server-only";
import { getSettings } from "@/lib/settings";
import { siteUrl } from "@/lib/site-url";
import type { DiscordFile, MessageBody } from "../api";
import { b, COLOR, cut, esc } from "../text";
import { cfg, type Analysis, type Batch, type Question, type Row } from "./batch";
import type { ImportResult } from "./types";

/**
 * custom_id format (Discord max 100 chars):
 *   imp:a:<batch>:<rev>:<question>[:<value>]   answer (buttons carry the value; menus send it)
 *   imp:m:<batch>:<rev>:<modal>                open a text box (price / sizes / explain / edit)
 *   imp:ms:<batch>:<rev>:<modal>               text box submitted
 *   imp:ok|x:<batch>:<rev>                     confirm & add / cancel
 *   imp:u|u2|ub:<batch>                        undo: ask / do / back
 * <rev> makes clicks on an older message harmless (refused as outdated).
 */
export const qid = (q: Question) => (q.kind === "size" ? `size.${Buffer.from(q.key).toString("base64url")}` : `${q.kind}.${q.idx}`);

const sizesText = (r: Row) => r.sizes.map((s) => `${s.raw}×${s.qty}`).join(" ") || "—";

export const productAdminUrl = (id: number) => {
  const base = siteUrl();
  return /^https?:\/\//.test(base) ? `${base}/ar/admin/products/${id}` : null;
};

const cancelButton = (batchId: number, rev: number) => ({ type: 2, style: 4, label: b("إلغاء الاستيراد", "Cancel import"), emoji: { name: "❌" }, custom_id: `imp:x:${batchId}:${rev}` });

function header(batch: Batch): string {
  return `📥 ${b("استيراد", "Import")} #${batch.id}${batch.fileName ? ` · ${batch.fileName}` : ""}`;
}

/* ───────────────────────── One question at a time ───────────────────────── */

export function questionMessage(batch: Batch, a: Analysis): MessageBody {
  const q = a.questions[0];
  const c = cfg();
  const id = batch.id;
  const rev = batch.rev;
  const base = `imp:a:${id}:${rev}:${qid(q)}`;
  const row = "idx" in q && q.kind !== "col" ? a.rows[q.idx] : undefined;
  const productLine = row ? `**${esc(row.names.ar)}**\n${esc(row.item.sourceName)}${row.item.rows ? ` · ${esc(row.item.rows)}` : ""}\n${b("المقاسات", "Sizes")}: ${esc(sizesText(row))}` : "";
  let text = "";
  const components: unknown[] = [];
  const buttons = (list: { label: string; value?: string; style?: number; modal?: string; emoji?: string }[]) => ({
    type: 1,
    components: list.map((x) => ({
      type: 2,
      style: x.style ?? 2,
      label: cut(x.label, 80),
      ...(x.emoji ? { emoji: { name: x.emoji } } : {}),
      custom_id: x.modal ? `imp:m:${id}:${rev}:${x.modal}` : `${base}:${x.value}`,
    })),
  });

  switch (q.kind) {
    case "col": {
      const col = batch.data!.columns[q.idx];
      text = `${b("عمود مش واضح بالملف", "Unclear column in the file")}: **${esc(col.column)}**\n${b("مثال", "Example")}: «${esc(col.sample)}»\n${b("تخميني", "My guess")}: ${esc(col.guess)}`;
      components.push(buttons([{ label: b("تجاهله", "Ignore it"), value: "ignore" }, { label: b("اشرحلي…", "Explain…"), modal: `col.${q.idx}`, style: 1, emoji: "✏️" }]));
      break;
    }
    case "ver":
      text = `${b("أي نسخة هاد المنتج؟", "Which version is this product?")}\n${productLine}`;
      components.push({
        type: 1,
        components: [
          {
            type: 3,
            custom_id: base,
            placeholder: b("اختر النسخة…", "Choose the version…"),
            options: [
              ...c.versions.slice(0, 24).map((v) => ({ label: cut(b(v.ar, v.en), 100), value: v.key, description: v.price ? `${v.price}` : undefined })),
              { label: b("تخطّى هالمنتج", "Skip this product"), value: "skip", emoji: { name: "⏭️" } },
            ],
          },
        ],
      });
      break;
    case "sea":
      text = `${b("أي موسم هاد المنتج؟", "Which season is this product?")}\n${productLine}`;
      components.push({
        type: 1,
        components: [
          {
            type: 3,
            custom_id: base,
            placeholder: b("اختر الموسم…", "Choose the season…"),
            options: [...c.seasons.slice(0, 24).map((s) => ({ label: cut(b(s.ar, s.en), 100), value: s.key })), { label: b("تخطّى هالمنتج", "Skip this product"), value: "skip", emoji: { name: "⏭️" } }],
          },
        ],
      });
      break;
    case "pri":
      text = `${b("ما في سعر بيع لهاد المنتج", "No sale price for this product")}\n${productLine}`;
      components.push(buttons([{ label: b("اكتب السعر…", "Enter price…"), modal: `pri.${q.idx}`, style: 1, emoji: "💰" }, { label: b("تخطّى", "Skip"), value: "skip" }]));
      break;
    case "qty":
      text = `${b("ما لقيت مقاسات وكميات لهاد المنتج", "No sizes/quantities found for this product")}\n${productLine}`;
      components.push(buttons([{ label: b("اكتب المقاسات…", "Enter sizes…"), modal: `qty.${q.idx}`, style: 1, emoji: "📏" }, { label: b("تخطّى", "Skip"), value: "skip" }]));
      break;
    case "size": {
      text = `${b("مقاس مش موجود عندك", "A size you don't have")}: **${esc(q.raw)}** (${q.pieces} ${b("قطعة", "pcs")})\n${b("بـ", "In")}: ${esc(q.products.join("، "))}`;
      components.push({
        type: 1,
        components: [
          {
            type: 3,
            custom_id: base,
            placeholder: b("شو أعمل فيه؟", "What should I do with it?"),
            options: [
              { label: b(`أضفه كمقاس جديد «${q.raw}»`, `Add as a new size "${q.raw}"`).slice(0, 100), value: "new", emoji: { name: "➕" } },
              ...a.sizeValues.slice(0, 23).map((v) => ({ label: cut(`= ${v.valueEn}${v.valueAr !== v.valueEn ? ` / ${v.valueAr}` : ""}`, 100), value: `v${v.id}` })),
              { label: b("تخطّى هالقطع", "Skip these pieces"), value: "skip", emoji: { name: "⏭️" } },
            ],
          },
        ],
      });
      break;
    }
    case "dup": {
      const r = a.rows[q.idx];
      text = `${b("هاد المنتج بشبه منتج موجود. نفس المنتج (زيادة كمية) ولا منتج جديد؟", "This looks like an existing product. Same product (add stock) or a new one?")}\n${productLine}`;
      components.push(
        buttons([
          ...r.candidates.map((cand) => ({ label: `= #${cand.id} ${cand.name}`, value: `p${cand.id}`, style: 1 })),
          { label: b("منتج جديد", "New product"), value: "new", style: 3 },
          { label: b("تخطّى", "Skip"), value: "skip" },
        ]),
      );
      break;
    }
  }
  components.push({ type: 1, components: [cancelButton(id, rev)] });
  return {
    content: "",
    embeds: [
      {
        title: cut(header(batch), 256),
        description: cut(`❓ ${b("سؤال", "Question")} 1/${a.questions.length}\n\n${text}`, 4096),
        color: COLOR.amber,
        footer: { text: `${a.rows.length} ${b("منتج", "products")} · ${a.pieces} ${b("قطعة", "pcs")} — ${b("ما انضاف شي لسا", "nothing added yet")}` },
      },
    ],
    components,
    attachments: [],
  };
}

/* ───────────────────────── Preview ───────────────────────── */

function rowLine(r: Row, cur: string): string {
  const icon = r.status === "new" ? "🆕" : r.status === "restock" ? "🔁" : "⏭️";
  const price = r.item.price !== null ? ` · ${r.item.price} ${cur}${r.item.priceFrom === "default" ? ` (${b("مقترح", "suggested")})` : ""}` : "";
  const why = r.problem === "has_colors" ? ` — ${b("المنتج إله ألوان، زيد الكمية من الأدمن", "product has colors, add stock in admin")}` : r.status === "skip" ? ` — ${b("متخطّى", "skipped")}` : "";
  const target = r.status === "restock" && r.product ? ` → #${r.product.id}` : "";
  return `${icon} ${esc(r.names.ar)}${target} · ${esc(sizesText(r))} · ${r.pieces}${price}${why}`;
}

/** A CSV anyone can open in Excel (UTF-8 BOM for Arabic). Cells that start like a formula are prefixed with ' so Excel never runs them. */
export function previewCsv(a: Analysis, cur: string): string {
  const cell = (v: unknown) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["#", "status", "product_ar", "product_en", "version", "season", "sizes", "pieces", `sale_price_${cur}`, "price_source", `cost_${cur}`, "existing_product_id", "file_rows", "note"];
  const lines = a.rows.map((r, i) => [
    i + 1,
    r.status === "new" ? "NEW" : r.status === "restock" ? "RESTOCK" : "SKIP",
    r.names.ar,
    r.names.en,
    r.item.version ?? "",
    r.item.season ?? "",
    r.sizes.map((s) => `${s.action === "skip" ? "(skip) " : ""}${s.action === "new_size" ? "(new) " : ""}${s.label}:${s.qty}`).join(" "),
    r.pieces,
    r.item.price ?? "",
    r.item.priceFrom ?? "",
    r.item.cost ?? "",
    r.product?.id ?? "",
    r.item.rows ?? "",
    r.problem ?? "",
  ]);
  return `\uFEFF${[head, ...lines].map((l) => l.map(cell).join(",")).join("\r\n")}\r\n`;
}

export async function previewMessage(batch: Batch, a: Analysis): Promise<{ body: MessageBody; files: DiscordFile[] }> {
  const cur = (await getSettings()).currencyCode;
  const lines = a.rows.map((r) => rowLine(r, cur));
  const shown: string[] = [];
  let len = 0;
  for (const l of lines) {
    if (len + l.length > 3300) {
      shown.push(`… +${lines.length - shown.length} ${b("بالملف المرفق", "in the attached file")}`);
      break;
    }
    shown.push(l);
    len += l.length + 1;
  }
  const notes = batch.data?.notes ?? [];
  const fields: { name: string; value: string; inline?: boolean }[] = [
    { name: b("منتجات", "Products"), value: `${a.newCount + a.restockCount}`, inline: true },
    { name: b("قطع", "Pieces"), value: `${a.pieces}`, inline: true },
    { name: b("جديد / زيادة", "New / restock"), value: `${a.newCount} / ${a.restockCount}${a.skipCount ? ` · ${b("متخطّى", "skipped")} ${a.skipCount}` : ""}`, inline: true },
  ];
  if (notes.length) fields.push({ name: b("ملاحظات", "Notes"), value: cut(notes.map((n) => `• ${esc(n)}`).join("\n"), 1024) });
  const canApply = a.newCount + a.restockCount > 0;
  return {
    body: {
      content: "",
      embeds: [
        {
          title: cut(`${header(batch)} — ${b("معاينة", "Preview")}`, 256),
          description: cut(`${b("راجع القائمة. ما انضاف شي لسا.", "Check the list. Nothing has been added yet.")}\n🆕 ${b("جديد (مخفي لحد ما تضيف صور)", "new (hidden until you add images)")} · 🔁 ${b("زيادة كمية", "restock")}\n\n${shown.join("\n")}`, 4096),
          color: COLOR.blue,
          fields,
          footer: { text: b("الأسعار المقترحة بتقدر تغيّرها بزر تعديل", "Suggested prices can be changed with Edit") },
        },
      ],
      components: [
        {
          type: 1,
          components: [
            ...(canApply ? [{ type: 2, style: 3, label: b("تأكيد وإضافة", "Confirm & add"), emoji: { name: "✅" }, custom_id: `imp:ok:${batch.id}:${batch.rev}` }] : []),
            { type: 2, style: 1, label: b("تعديل", "Edit"), emoji: { name: "✏️" }, custom_id: `imp:m:${batch.id}:${batch.rev}:edit` },
            cancelButton(batch.id, batch.rev),
          ],
        },
      ],
    },
    files: [{ name: `import-${batch.id}-preview.csv`, data: previewCsv(a, cur), contentType: "text/csv; charset=utf-8" }],
  };
}

/* ───────────────────────── After adding / undo ───────────────────────── */

export function appliedMessage(batch: Batch, r: ImportResult, opts: { undone?: boolean; notice?: string } = {}): MessageBody {
  const lines = [
    `🆕 ${b("منتجات جديدة (مخفية)", "New products (hidden)")}: **${r.created.length}**`,
    `🔁 ${b("زيادة كمية", "Restocked")}: **${r.restocked.length}**`,
    `📦 ${b("قطع", "Pieces")}: **${r.pieces}**`,
  ];
  if (r.newSizeValueIds.length) lines.push(`➕ ${b("مقاسات جديدة", "New sizes")}: ${r.newSizeValueIds.length}`);
  if (opts.undone) lines.push("", `↩️ ${b("تم التراجع: الكميات انشالت والمنتجات الجديدة انأرشفت", "Undone: pieces removed, new products archived")}${batch.undoneBy ? ` — ${esc(batch.undoneBy)}` : ""}`);
  else if (r.created.length) lines.push("", b("أضف صور للمنتجات الجديدة وبعدين انشرها (الروابط تحت).", "Add images to the new products, then publish them (links below)."));
  return {
    content: opts.notice ?? "",
    embeds: [
      {
        title: cut(`${header(batch)} — ${opts.undone ? b("تم التراجع", "Undone") : b("انضاف ✅", "Added ✅")}`, 256),
        description: cut(lines.join("\n"), 4096),
        color: opts.undone ? COLOR.gray : COLOR.green,
        footer: { text: `${b("بواسطة", "by")} ${batch.appliedBy ?? "?"}`.slice(0, 2048) },
      },
    ],
    components: opts.undone
      ? []
      : [{ type: 1, components: [{ type: 2, style: 2, label: b("تراجع", "Undo"), emoji: { name: "↩️" }, custom_id: `imp:u:${batch.id}` }] }],
  };
}

/** Admin links for every new product, split over messages (≤10 embeds × ~3800 chars each). */
export function adminLinkMessages(r: ImportResult): MessageBody[] {
  if (!r.created.length) return [];
  const lines = r.created.map((c) => {
    const url = productAdminUrl(c.productId);
    return url ? `• [${esc(cut(c.name, 120))}](${url})` : `• #${c.productId} ${esc(cut(c.name, 120))}`;
  });
  const chunks: string[] = [];
  let cur = "";
  for (const l of lines) {
    if (cur.length + l.length + 1 > 3800) {
      chunks.push(cur);
      cur = "";
    }
    cur += `${l}\n`;
  }
  if (cur) chunks.push(cur);
  const msgs: MessageBody[] = [];
  for (let i = 0; i < chunks.length; i += 10) {
    msgs.push({
      content: i === 0 ? `🔗 ${b("روابط المنتجات الجديدة بالأدمن (مخفية لحد ما تنشرها)", "New products in admin (hidden until you publish them)")}` : "",
      embeds: chunks.slice(i, i + 10).map((d) => ({ description: d, color: COLOR.blue })),
    });
  }
  return msgs;
}

export function simpleMessage(batch: Batch | null, text: string, color: number = COLOR.gray): MessageBody {
  return { content: "", embeds: [{ title: batch ? cut(header(batch), 256) : `📥 ${b("استيراد", "Import")}`, description: cut(text, 4096), color }], components: [], attachments: [] };
}
