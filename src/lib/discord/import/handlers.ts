import "server-only";
import { editOriginal, followUp } from "../api";
import { anthropicEnabled } from "../config";
import { deferThen, json, R, say, type Interaction, type Reply } from "../respond";
import { b, COLOR } from "../text";
import { mapSupplierFile, ImportAiError } from "./ai";
import { analyze, applyBatch, cancelBatch, cfg, createBatch, getBatch, saveDraft, sizeKey, undoBatch, type Analysis, type Batch } from "./batch";
import { downloadDiscordAttachment, fileKind, fileToText, ImportFileError, MAX_FILE_BYTES } from "./file";
import type { ImportDraft, ImportItem } from "./types";
import { adminLinkMessages, appliedMessage, previewMessage, questionMessage, simpleMessage } from "./view";

/* ───────────────────────── Messages for errors ───────────────────────── */

const FILE_ERRORS: Record<ImportFileError["code"], string> = {
  type: b("بس ملفات ‎.xlsx أو ‎.csv", "Only .xlsx or .csv files"),
  size: b("الملف أكبر من 5 ميغا", "The file is larger than 5 MB"),
  host: b("الملف لازم يكون مرفق بديسكورد", "The file must be a Discord attachment"),
  download: b("ما قدرت أنزّل الملف، جرّب كمان مرة", "Couldn't download the file, try again"),
  read: b("ما قدرت أقرأ الملف (لازم يكون ‎.xlsx أو ‎.csv صحيح)", "Couldn't read the file (must be a valid .xlsx or .csv)"),
  empty: b("الملف فاضي", "The file is empty"),
  too_big: b("الملف كبير كتير للقراءة مرة وحدة — قسّمه لملفين", "The file is too big to read at once — split it into two files"),
};

const AI_ERRORS: Record<ImportAiError["code"], string> = {
  no_key: b("الاستيراد بحاجة ANTHROPIC_API_KEY", "Import needs ANTHROPIC_API_KEY"),
  refused: b("ما قدرت أقرأ هالملف (رفض)، جرّب ملف ثاني", "The file couldn't be read (declined), try another file"),
  too_long: b("الملف فيه منتجات كتير لمرة وحدة — قسّمه", "Too many products for one read — split the file"),
  invalid: b("القراءة طلعت غلط، جرّب كمان مرة", "The reading came back invalid, try again"),
  api: b("خدمة القراءة مش متاحة هلأ، جرّب بعد شوي", "The reading service is unavailable right now, try again shortly"),
};

function errorText(e: unknown): string | null {
  if (e instanceof ImportFileError) return FILE_ERRORS[e.code];
  if (e instanceof ImportAiError) return AI_ERRORS[e.code];
  return null;
}

/** Message for the batch as it is now: next question, or the preview. */
async function render(batch: Batch, a?: Analysis): Promise<Reply> {
  if (batch.status === "applied" && batch.result) return { body: appliedMessage(batch, batch.result) };
  if (batch.status === "cancelled") return { body: batch.undoneAt && batch.result ? appliedMessage(batch, batch.result, { undone: true }) : simpleMessage(batch, `❌ ${b("انلغى الاستيراد، ما انضاف شي", "Import cancelled, nothing was added")}`) };
  if (!batch.data) return { body: simpleMessage(batch, `⏳ ${b("لسا عم بقرأ الملف…", "Still reading the file…")}`) };
  const analysis = a ?? (await analyze(batch.data));
  if (analysis.questions.length) return { body: questionMessage(batch, analysis) };
  return previewMessage(batch, analysis);
}

/** Show the batch's current state with a short notice (e.g. "already answered"). */
async function renderWithNotice(id: number, notice: string): Promise<Reply> {
  const batch = await getBatch(id);
  if (!batch) return { body: simpleMessage(null, b("الاستيراد مش موجود", "Import not found")) };
  const r = await render(batch);
  return { ...r, body: { ...r.body, content: notice } };
}

const sizeLabels = async () => (await analyze({ items: [], sizeMap: {}, columns: [], notes: [], instructions: [] })).sizeValues.map((v) => v.valueEn);

/* ───────────────────────── /import ───────────────────────── */

export function importCommand(i: Interaction, actor: string): Response {
  if (!anthropicEnabled()) return say(`⚠️ ${AI_ERRORS.no_key}`);
  const fileOpt = i.data?.options?.find((o) => o.name === "file")?.value;
  const att = typeof fileOpt === "string" ? i.data?.resolved?.attachments?.[fileOpt] : undefined;
  if (!att) return say(b("أرفق ملف ‎.xlsx أو ‎.csv", "Attach an .xlsx or .csv file"));
  if (!fileKind(att.filename)) return say(`⚠️ ${FILE_ERRORS.type}`);
  if (!(att.size > 0) || att.size > MAX_FILE_BYTES) return say(`⚠️ ${FILE_ERRORS.size}`);
  const noteRaw = i.data?.options?.find((o) => o.name === "note")?.value;
  const note = typeof noteRaw === "string" && noteRaw.trim() ? noteRaw.trim().slice(0, 500) : null;

  // Not ephemeral: the import (and its Undo button) stays in the channel.
  return deferThen(i, R.DEFER_MESSAGE, async () => {
    const id = await createBatch({ createdBy: actor, fileName: att.filename, fileSize: att.size, note });
    const base = await getBatch(id);
    try {
      const { kind, bytes } = await downloadDiscordAttachment(att);
      const { text } = fileToText(kind, bytes);
      await editOriginal(i.application_id, i.token, simpleMessage(base, `⏳ ${b("عم بقرأ الملف وبرتّب المنتجات…", "Reading the file and sorting the products…")}`, COLOR.amber)).catch(() => {});
      const ai = await mapSupplierFile({ text, note, instructions: [], cfg: cfg(), sizes: await sizeLabels() });
      const draft: ImportDraft = { items: ai.items, sizeMap: {}, columns: ai.columns, notes: ai.notes, instructions: [] };
      const saved = await saveDraft(id, 0, draft, { sourceText: text });
      if (!saved) return renderWithNotice(id, "");
      if (!saved.analysis.rows.length) {
        await cancelBatch(id);
        return { body: simpleMessage(saved.batch, `⚠️ ${b("ما لقيت منتجات بالملف", "No products found in the file")}`) };
      }
      return render(saved.batch, saved.analysis);
    } catch (e) {
      await cancelBatch(id).catch(() => {});
      const msg = errorText(e);
      if (!msg) throw e;
      return { body: simpleMessage(base, `⚠️ ${msg}`, COLOR.red) };
    }
  });
}

/* ───────────────────────── Answers ───────────────────────── */

const toLatinDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));

/** "S:2 M:3 XL=1" → sizes (an explicit ":" "=" "×" or "*" between size and quantity). */
export function parseSizesText(raw: string): ImportItem["sizes"] {
  const out: ImportItem["sizes"] = [];
  for (const m of toLatinDigits(raw).matchAll(/([\p{L}\p{N}/.\-]{1,20})\s*[:=×*]\s*(\d{1,6})/gu)) {
    const qty = Number(m[2]);
    if (qty < 1 || qty > 100_000) continue;
    const same = out.find((s) => sizeKey(s.size) === sizeKey(m[1]));
    if (same) same.qty += qty;
    else out.push({ size: m[1], qty });
  }
  return out;
}

/** Apply one answer to the draft. Returns false when the answer doesn't fit (stale / invalid). */
function applyAnswer(draft: ImportDraft, q: string, value: string): boolean {
  const [kind, arg] = q.split(".");
  const c = cfg();
  if (kind === "size") {
    const key = Buffer.from(arg ?? "", "base64url").toString("utf8");
    if (!key) return false;
    if (value === "new" || value === "skip") draft.sizeMap[key] = { to: value };
    else if (/^v\d+$/.test(value)) draft.sizeMap[key] = { to: "value", valueId: Number(value.slice(1)) };
    else return false;
    return true;
  }
  const idx = Number(arg);
  if (kind === "col") {
    const col = draft.columns[idx];
    if (!col || value !== "ignore") return false;
    col.resolved = "ignored";
    return true;
  }
  const item = draft.items[idx];
  if (!item) return false;
  if (value === "skip") {
    item.skip = true;
    return true;
  }
  switch (kind) {
    case "ver":
      if (!c.versions.some((v) => v.key === value)) return false;
      item.version = value;
      return true;
    case "sea":
      if (!c.seasons.some((s) => s.key === value)) return false;
      item.season = value;
      return true;
    case "dup":
      if (value === "new") item.forceNew = true;
      else if (/^p\d+$/.test(value)) item.linkProductId = Number(value.slice(1));
      else return false;
      return true;
  }
  return false;
}

/** Load the batch for a change on message rev `rev`; null + reply when it can't be changed any more. */
async function loadForChange(id: number, rev: number): Promise<{ batch: Batch & { data: ImportDraft } } | { reply: Reply }> {
  const batch = await getBatch(id);
  if (!batch) return { reply: { body: simpleMessage(null, b("الاستيراد مش موجود", "Import not found")) } };
  if (batch.rev !== rev || !batch.data || !["awaiting_answers", "ready"].includes(batch.status)) {
    return { reply: await renderWithNotice(id, `ℹ️ ${b("هالرسالة كانت قديمة — هاي الحالة الحالية", "That message was outdated — this is the current state")}`) };
  }
  return { batch: batch as Batch & { data: ImportDraft } };
}

/** Re-read the file with the corrections so far (Edit / explained column). */
async function rereadWith(i: Interaction, batch: Batch & { data: ImportDraft }, instruction: string, markColumn?: number): Promise<Reply> {
  await editOriginal(i.application_id, i.token, { ...simpleMessage(batch, `⏳ ${b("عم بعيد قراءة الملف مع تعديلك…", "Re-reading the file with your correction…")}`, COLOR.amber) }).catch(() => {});
  const instructions = [...batch.data.instructions, instruction.slice(0, 1000)].slice(-10);
  const ai = await mapSupplierFile({ text: batch.sourceText ?? "", note: batch.note, instructions, previous: batch.data.items, cfg: cfg(), sizes: await sizeLabels() });
  // Columns already explained/ignored stay answered.
  const done = new Map(batch.data.columns.filter((c) => c.resolved).map((c) => [c.column, c.resolved]));
  if (markColumn !== undefined && batch.data.columns[markColumn]) done.set(batch.data.columns[markColumn].column, "explained");
  const columns = ai.columns.map((c) => ({ ...c, resolved: done.get(c.column) }));
  const draft: ImportDraft = { items: ai.items, sizeMap: batch.data.sizeMap, columns, notes: ai.notes, instructions };
  const saved = await saveDraft(batch.id, batch.rev, draft);
  return saved ? render(saved.batch, saved.analysis) : renderWithNotice(batch.id, `ℹ️ ${b("صار تغيير بنفس الوقت — هاي الحالة الحالية", "Changed at the same time — this is the current state")}`);
}

const MODAL_TITLES: Record<string, [string, string, string, number]> = {
  // kind: [title, input label, placeholder, style (1 short, 2 paragraph)]
  pri: [b("السعر", "Price"), b("سعر البيع للقطعة", "Sale price per piece"), "120", 1],
  qty: [b("المقاسات", "Sizes"), b("مقاس:كمية", "size:quantity"), "S:2 M:3 L:1", 1],
  col: [b("شرح العمود", "Explain column"), b("شو معنى هالعمود؟", "What does this column mean?"), b("مثلاً: هاد سعر الجملة بالدولار", "e.g. this is the wholesale price in USD"), 2],
  edit: [b("تعديل", "Edit"), b("شو بدك أعدّل؟", "What should I change?"), b("مثلاً: سعر المشجع 110، احذف X", "e.g. fan price 110, remove X"), 2],
};

/** Buttons, menus and text boxes of the import. */
export function importComponent(i: Interaction, actor: string): Response {
  const parts = (i.data?.custom_id ?? "").split(":");
  const [, action, idPart, revPart, q, value] = parts;
  const id = Number(idPart);
  const rev = Number(revPart);
  if (!Number.isSafeInteger(id) || id <= 0) return say(b("طلب غير صحيح", "Invalid request"));

  // Undo (on the "added" message): ask first, on the same message.
  if (action === "u")
    return json({
      type: R.UPDATE,
      data: {
        content: `⚠️ ${b("متأكد؟ رح تنشال الكميات اللي انضافت، والمنتجات الجديدة تنأرشف.", "Sure? The added pieces will be removed and the new products archived.")}`,
        components: [
          {
            type: 1,
            components: [
              { type: 2, style: 4, label: b("نعم، تراجع", "Yes, undo"), custom_id: `imp:u2:${id}` },
              { type: 2, style: 2, label: b("رجوع", "Back"), custom_id: `imp:ub:${id}` },
            ],
          },
        ],
        allowed_mentions: { parse: [] },
      },
    });
  if (action === "ub") return deferThen(i, R.DEFER_UPDATE, async () => renderWithNotice(id, ""));
  if (action === "u2")
    return deferThen(i, R.DEFER_UPDATE, async () => {
      const r = await undoBatch(id, actor);
      if (r.ok) return renderWithNotice(id, `↩️ ${b("تم التراجع", "Undone")}`);
      const why =
        r.reason === "sold"
          ? `${b("ما بقدر أتراجع: في قطع انباعت من", "Can't undo: pieces were already sold of")} ${(r.products ?? []).join("، ")}`
          : r.reason === "stock_changed"
            ? b("ما بقدر أتراجع: المخزون تغيّر بعد الاستيراد (عدّله من الأدمن)", "Can't undo: stock changed after the import (fix it in admin)")
            : b("ما في شي للتراجع عنه", "Nothing to undo");
      return renderWithNotice(id, `⚠️ ${why}`);
    });

  if (!Number.isSafeInteger(rev) || rev < 0) return say(b("طلب غير صحيح", "Invalid request"));

  if (action === "x")
    return deferThen(i, R.DEFER_UPDATE, async () => {
      const batch = await getBatch(id);
      if (batch && batch.rev !== rev && batch.status !== "applied") return renderWithNotice(id, `ℹ️ ${b("هالرسالة كانت قديمة", "That message was outdated")}`);
      await cancelBatch(id);
      return renderWithNotice(id, "");
    });

  if (action === "ok")
    return deferThen(i, R.DEFER_UPDATE, async () => {
      await editOriginal(i.application_id, i.token, { components: [] }).catch(() => {}); // no second click while adding
      const r = await applyBatch(id, rev, actor);
      if (!r.ok) {
        const why =
          r.reason === "questions"
            ? b("في أسئلة لازم تنجاوب أول", "Some questions need answers first")
            : r.reason === "no_size_attr"
              ? b("ما في خاصية «المقاس» (size) بالمتجر", "The store has no \"size\" attribute")
              : r.reason === "nothing"
                ? b("ما في شي للإضافة", "Nothing to add")
                : r.batch?.status === "applied"
                  ? b("انضاف من قبل — ما انضاف مرة ثانية", "Already added — not added again")
                  : b("هالرسالة كانت قديمة", "That message was outdated");
        return renderWithNotice(id, `ℹ️ ${why}`);
      }
      for (const m of adminLinkMessages(r.result)) await followUp(i.application_id, i.token, m).catch((e) => console.error("[discord-import] links:", (e as Error).message));
      return { body: appliedMessage(r.batch, r.result) };
    });

  if (action === "a") {
    const val = value ?? i.data?.values?.[0] ?? "";
    if (!q || !val || val.length > 40) return say(b("طلب غير صحيح", "Invalid request"));
    return deferThen(i, R.DEFER_UPDATE, async () => {
      const l = await loadForChange(id, rev);
      if ("reply" in l) return l.reply;
      const draft = structuredClone(l.batch.data);
      if (!applyAnswer(draft, q, val)) return renderWithNotice(id, `ℹ️ ${b("هالجواب ما بنفع، جرّب كمان مرة", "That answer doesn't fit, try again")}`);
      const saved = await saveDraft(id, rev, draft);
      return saved ? render(saved.batch, saved.analysis) : renderWithNotice(id, "");
    });
  }

  // Open a text box (no DB here: must answer within 3 s).
  if (action === "m") {
    const kind = (q ?? "").split(".")[0];
    const t = MODAL_TITLES[kind];
    if (!t) return say(b("طلب غير صحيح", "Invalid request"));
    return json({
      type: R.MODAL,
      data: {
        custom_id: `imp:ms:${id}:${rev}:${q}`,
        title: t[0].slice(0, 45),
        components: [{ type: 1, components: [{ type: 4, custom_id: "v", label: t[1].slice(0, 45), style: t[3], placeholder: t[2].slice(0, 100), required: true, max_length: t[3] === 2 ? 1000 : 200 }] }],
      },
    });
  }

  // Text box submitted.
  if (action === "ms") {
    const text = (i.data?.components?.flatMap((r) => r.components ?? []).find((c) => c.custom_id === "v")?.value ?? "").trim();
    const [kind, arg] = (q ?? "").split(".");
    if (!text) return say(b("فاضي", "Empty"));
    return deferThen(i, R.DEFER_UPDATE, async () => {
      const l = await loadForChange(id, rev);
      if ("reply" in l) return l.reply;
      const batch = l.batch;
      if (kind === "edit") return rereadWith(i, batch, text);
      if (kind === "col") {
        const col = batch.data.columns[Number(arg)];
        if (!col) return renderWithNotice(id, "");
        return rereadWith(i, batch, `Column "${col.column}": ${text}`, Number(arg));
      }
      const draft = structuredClone(batch.data);
      const item = draft.items[Number(arg)];
      if (!item) return renderWithNotice(id, "");
      if (kind === "pri") {
        const n = Number(toLatinDigits(text).replace(/[^\d.]/g, ""));
        if (!(n > 0 && n <= 100_000)) return renderWithNotice(id, `⚠️ ${b("السعر لازم يكون رقم أكبر من 0", "The price must be a number above 0")}`);
        item.price = Math.round(n * 100) / 100;
        item.priceFrom = "manual";
      } else if (kind === "qty") {
        const sizes = parseSizesText(text);
        if (!sizes.length) return renderWithNotice(id, `⚠️ ${b("اكتبها هيك: S:2 M:3", "Write it like: S:2 M:3")}`);
        item.sizes = sizes;
      } else return renderWithNotice(id, "");
      const saved = await saveDraft(id, rev, draft);
      return saved ? render(saved.batch, saved.analysis) : renderWithNotice(id, "");
    });
  }

  return say(b("هالزر قديم، جرّب من جديد", "This button is outdated, try again"));
}
