import "server-only";
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { ImportConfig } from "@/core/import-presets";
import { importConfig } from "@/custom/import-config";
import { invalidate } from "@/lib/cache";
import { moveStock, OutOfStockError } from "@/lib/inventory";
import { notifyBackInStock } from "@/lib/back-in-stock";
import { money, slugify } from "@/lib/utils";
import { insertVariant } from "@/lib/variants-db";
import type { ImportDraft, ImportItem, ImportResult, SizeAnswer } from "./types";

export type Batch = typeof schema.importBatches.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const cfg = (): ImportConfig => importConfig;

/* ───────────────────────── Keys & names ───────────────────────── */

/** "XXL" and "2XL" are the same size; spaces and case don't matter. */
export function sizeKey(s: string): string {
  const k = s.trim().toUpperCase().replace(/\s+/g, "");
  return ({ XXL: "2XL", XXXL: "3XL", XXXXL: "4XL", XXXXXL: "5XL" } as Record<string, string>)[k] ?? k;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Same product = same name + version + season. */
export const productKey = (i: Pick<ImportItem, "nameEn" | "version" | "season">) => `${norm(i.nameEn)}|${i.version ?? ""}|${i.season ?? ""}`.slice(0, 400);

/** Shop names with season and version, e.g. "Real Madrid Home Jersey 25/26 – Player version". */
export function productNames(i: Pick<ImportItem, "nameEn" | "nameAr" | "version" | "season">, c = cfg()) {
  const v = c.versions.find((x) => x.key === i.version);
  const s = c.seasons.find((x) => x.key === i.season);
  return {
    en: `${[i.nameEn, s?.en].filter(Boolean).join(" ")}${v ? ` – ${v.en}` : ""}`.slice(0, 200),
    ar: `${[i.nameAr, s?.ar].filter(Boolean).join(" ")}${v ? ` – ${v.ar}` : ""}`.slice(0, 200),
  };
}

/**
 * After reading / every answer: merge duplicates (same key) and fill the
 * suggested price from the version (or the store default) when there is none.
 */
export function normalizeItems(items: ImportItem[], c = cfg()): ImportItem[] {
  const out: ImportItem[] = [];
  const byKey = new Map<string, ImportItem>();
  for (const raw of items) {
    const it: ImportItem = { ...raw, sizes: raw.sizes.map((s) => ({ ...s })) };
    if (it.price === null || it.priceFrom === "default") {
      const p = c.versions.find((v) => v.key === it.version)?.price ?? c.defaultPrice;
      it.price = p ?? null;
      it.priceFrom = p !== null && p !== undefined ? "default" : null;
    }
    const k = productKey(it);
    const same = it.skip ? undefined : byKey.get(k);
    if (same) {
      for (const s of it.sizes) {
        const t = same.sizes.find((x) => sizeKey(x.size) === sizeKey(s.size));
        if (t) t.qty += s.qty;
        else same.sizes.push(s);
      }
      if (same.cost === null) same.cost = it.cost;
      if (same.priceFrom !== "file" && same.priceFrom !== "manual" && (it.priceFrom === "file" || it.priceFrom === "manual")) {
        same.price = it.price;
        same.priceFrom = it.priceFrom;
      }
      continue;
    }
    if (!it.skip) byKey.set(k, it);
    out.push(it);
  }
  return out;
}

/* ───────────────────────── Analysis: new vs restock, questions ───────────────────────── */

export type SizeValue = { id: number; valueEn: string; valueAr: string; sortOrder: number };

export type RowSize = { raw: string; key: string; qty: number; valueId: number | null; label: string; action: "ok" | "new_size" | "skip" | "unknown"; variantId: number | null };

export type Row = {
  idx: number;
  item: ImportItem;
  names: { en: string; ar: string };
  key: string;
  status: "new" | "restock" | "skip";
  product?: { id: number; name: string };
  sizes: RowSize[];
  pieces: number;
  /** Why it won't be added (shown in the preview). */
  problem?: string;
  /** Existing products that look like this new one. */
  candidates: { id: number; name: string }[];
};

export type Question =
  | { kind: "col"; idx: number }
  | { kind: "ver"; idx: number }
  | { kind: "sea"; idx: number }
  | { kind: "pri"; idx: number }
  | { kind: "qty"; idx: number }
  | { kind: "size"; key: string; raw: string; pieces: number; products: string[] }
  | { kind: "dup"; idx: number };

export type Analysis = { rows: Row[]; questions: Question[]; sizeValues: SizeValue[]; pieces: number; newCount: number; restockCount: number; skipCount: number };

async function sizeValues(): Promise<SizeValue[]> {
  const attr = await db.query.attributes.findFirst({ where: eq(schema.attributes.code, "size"), columns: { id: true } });
  if (!attr) return [];
  return db
    .select({ id: schema.attributeValues.id, valueEn: schema.attributeValues.valueEn, valueAr: schema.attributeValues.valueAr, sortOrder: schema.attributeValues.sortOrder })
    .from(schema.attributeValues)
    .where(eq(schema.attributeValues.attributeId, attr.id))
    .orderBy(schema.attributeValues.sortOrder, schema.attributeValues.id);
}

export async function analyze(draft: ImportDraft): Promise<Analysis> {
  const c = cfg();
  const values = await sizeValues();
  const valueByKey = new Map<string, SizeValue>();
  for (const v of values) for (const k of [sizeKey(v.valueEn), sizeKey(v.valueAr)]) if (k && !valueByKey.has(k)) valueByKey.set(k, v);

  const items = draft.items;
  const keys = [...new Set(items.map((i) => productKey(i)))];
  const keyRows = keys.length
    ? await db.select({ key: schema.importProductKeys.key, productId: schema.importProductKeys.productId }).from(schema.importProductKeys).where(inArray(schema.importProductKeys.key, keys))
    : [];
  const productByKey = new Map(keyRows.map((r) => [r.key, r.productId]));

  // Names of every product (for exact-name matches and "looks like" candidates).
  const p = schema.products;
  const all = await db.select({ id: p.id, nameEn: p.nameEn, nameAr: p.nameAr, status: p.status }).from(p).orderBy(desc(p.id)).limit(20000);
  const byId = new Map(all.map((r) => [r.id, r]));
  const byNameEn = new Map<string, number>();
  const byNameAr = new Map<string, number>();
  for (const r of all.filter((x) => x.status !== "archived").concat(all.filter((x) => x.status === "archived"))) {
    if (!byNameEn.has(norm(r.nameEn))) byNameEn.set(norm(r.nameEn), r.id);
    if (!byNameAr.has(norm(r.nameAr))) byNameAr.set(norm(r.nameAr), r.id);
  }

  const rowsBase = items.map((item, idx) => {
    const names = productNames(item, c);
    const key = productKey(item);
    let productId: number | undefined;
    if (item.linkProductId && byId.has(item.linkProductId)) productId = item.linkProductId;
    else if (!item.forceNew) productId = productByKey.get(key) ?? byNameEn.get(norm(names.en)) ?? byNameAr.get(norm(names.ar));
    return { idx, item, names, key, productId };
  });

  // Variants of matched products: size value → variant (size-only variants).
  const matchedIds = [...new Set(rowsBase.map((r) => r.productId).filter((x): x is number => !!x))];
  const variants = matchedIds.length
    ? await db.query.productVariants.findMany({
        where: inArray(schema.productVariants.productId, matchedIds),
        columns: { id: true, productId: true },
        with: { options: { columns: { attributeValueId: true } } },
      })
    : [];
  const sizeIds = new Set(values.map((v) => v.id));

  const rows: Row[] = rowsBase.map(({ idx, item, names, key, productId }) => {
    const pv = productId ? variants.filter((v) => v.productId === productId) : [];
    const hasOtherAttrs = pv.some((v) => v.options.length !== 1 || !sizeIds.has(v.options[0].attributeValueId));
    const sizes: RowSize[] = item.sizes.map((s) => {
      const k = sizeKey(s.size);
      const ans: SizeAnswer | undefined = draft.sizeMap[k];
      const val = valueByKey.get(k) ?? (ans?.to === "value" ? values.find((v) => v.id === ans.valueId) : undefined);
      const action: RowSize["action"] = val ? "ok" : ans?.to === "new" ? "new_size" : ans?.to === "skip" ? "skip" : "unknown";
      const variant = val ? pv.find((v) => v.options.length === 1 && v.options[0].attributeValueId === val.id) : undefined;
      return { raw: s.size, key: k, qty: s.qty, valueId: val?.id ?? null, label: val?.valueEn ?? s.size, action, variantId: variant?.id ?? null };
    });
    const pieces = sizes.filter((s) => s.action !== "skip").reduce((n, s) => n + s.qty, 0);
    const product = productId ? { id: productId, name: byId.get(productId)?.nameAr ?? `#${productId}` } : undefined;
    let status: Row["status"] = item.skip ? "skip" : product ? "restock" : "new";
    let problem: string | undefined;
    if (status === "restock" && hasOtherAttrs) {
      status = "skip";
      problem = "has_colors";
    }
    let candidates: Row["candidates"] = [];
    if (status === "new" && !item.forceNew) {
      const base = [norm(item.nameEn), norm(item.nameAr)].filter((s) => s.length >= 3);
      candidates = all
        .filter((r) => r.status !== "archived" && base.some((b) => norm(r.nameEn).includes(b) || norm(r.nameAr).includes(b)))
        .slice(0, 3)
        .map((r) => ({ id: r.id, name: r.nameAr }));
    }
    return { idx, item, names, key, status, product, sizes, pieces, problem, candidates };
  });

  const questions: Question[] = [];
  draft.columns.forEach((col, idx) => !col.resolved && questions.push({ kind: "col", idx }));
  const live = rows.filter((r) => r.status !== "skip");
  if (c.versions.length) for (const r of live) if (!r.item.version) questions.push({ kind: "ver", idx: r.idx });
  if (c.seasons.length) for (const r of live) if (!r.item.season) questions.push({ kind: "sea", idx: r.idx });
  for (const r of live) if (r.item.price === null) questions.push({ kind: "pri", idx: r.idx });
  for (const r of live) if (!r.item.sizes.length) questions.push({ kind: "qty", idx: r.idx });
  const unknown = new Map<string, { raw: string; pieces: number; products: string[] }>();
  for (const r of live)
    for (const s of r.sizes)
      if (s.action === "unknown") {
        const u = unknown.get(s.key) ?? { raw: s.raw, pieces: 0, products: [] };
        u.pieces += s.qty;
        if (u.products.length < 5) u.products.push(r.names.ar);
        unknown.set(s.key, u);
      }
  for (const [key, u] of unknown) questions.push({ kind: "size", key, ...u });
  for (const r of live) if (r.status === "new" && r.candidates.length && !r.item.forceNew && !r.item.linkProductId) questions.push({ kind: "dup", idx: r.idx });

  const counted = rows.filter((r) => r.status !== "skip" && r.pieces > 0);
  return {
    rows,
    questions,
    sizeValues: values,
    pieces: counted.reduce((n, r) => n + r.pieces, 0),
    newCount: counted.filter((r) => r.status === "new").length,
    restockCount: counted.filter((r) => r.status === "restock").length,
    skipCount: rows.length - counted.length,
  };
}

/* ───────────────────────── Batch storage ───────────────────────── */

export async function createBatch(v: { createdBy: string; fileName: string; fileSize: number; note: string | null }): Promise<number> {
  const [row] = await db
    .insert(schema.importBatches)
    .values({ createdBy: v.createdBy, fileName: v.fileName.slice(0, 200), fileSize: v.fileSize, note: v.note, status: "draft" })
    .returning({ id: schema.importBatches.id });
  return row.id;
}

export async function getBatch(id: number): Promise<Batch | null> {
  return (await db.query.importBatches.findFirst({ where: eq(schema.importBatches.id, id) })) ?? null;
}

/**
 * Save a new draft (rev must still be `rev`: a click on an older message loses).
 * Status follows the questions: some left → awaiting_answers, none → ready.
 */
export async function saveDraft(id: number, rev: number, draft: ImportDraft, extra: { sourceText?: string } = {}): Promise<{ batch: Batch; analysis: Analysis } | null> {
  const items = normalizeItems(draft.items);
  const next: ImportDraft = { ...draft, items };
  const analysis = await analyze(next);
  const status = analysis.questions.length ? "awaiting_answers" : "ready";
  const [batch] = await db
    .update(schema.importBatches)
    .set({ data: next, status, rev: rev + 1, ...(extra.sourceText !== undefined ? { sourceText: extra.sourceText } : {}) })
    .where(and(eq(schema.importBatches.id, id), eq(schema.importBatches.rev, rev), inArray(schema.importBatches.status, ["draft", "awaiting_answers", "ready"])))
    .returning();
  return batch ? { batch, analysis } : null;
}

export async function cancelBatch(id: number): Promise<boolean> {
  const r = await db
    .update(schema.importBatches)
    .set({ status: "cancelled", rev: sql`${schema.importBatches.rev} + 1` })
    .where(and(eq(schema.importBatches.id, id), inArray(schema.importBatches.status, ["draft", "awaiting_answers", "ready"])))
    .returning({ id: schema.importBatches.id });
  return r.length > 0;
}

/* ───────────────────────── Apply (once) ───────────────────────── */

async function uniqueSlug(tx: Tx, base: string): Promise<string> {
  let slug = base;
  for (let i = 2; i < 100; i++) {
    const clash = await tx.query.products.findFirst({ where: eq(schema.products.slug, slug), columns: { id: true } });
    if (!clash) return slug;
    slug = `${base}-${i}`;
  }
  return `${base}-${Date.now()}`;
}

export type ApplyOutcome = { ok: true; batch: Batch; result: ImportResult } | { ok: false; reason: "not_ready" | "outdated" | "questions" | "no_size_attr" | "nothing"; batch: Batch | null };

/**
 * Add everything in ONE transaction. The first statement flips ready → applied
 * (with the rev shown on the clicked message), so a double click, a second admin
 * or a retry can never add twice: the second one finds nothing to flip.
 */
export async function applyBatch(id: number, rev: number, actor: string): Promise<ApplyOutcome> {
  const before = await getBatch(id);
  if (!before?.data || before.status !== "ready") return { ok: false, reason: "not_ready", batch: before };
  if (before.rev !== rev) return { ok: false, reason: "outdated", batch: before };
  const analysis = await analyze(before.data);
  if (analysis.questions.length) return { ok: false, reason: "questions", batch: before };
  const rows = analysis.rows.filter((r) => r.status !== "skip" && r.pieces > 0);
  if (!rows.length) return { ok: false, reason: "nothing", batch: before };
  const sizeAttr = await db.query.attributes.findFirst({ where: eq(schema.attributes.code, "size"), columns: { id: true } });
  if (!sizeAttr) return { ok: false, reason: "no_size_attr", batch: before };

  const note = `Discord import #${id}${before.fileName ? ` (${before.fileName})` : ""}`.slice(0, 300);
  const outcome = await db.transaction(async (tx) => {
    const [batch] = await tx
      .update(schema.importBatches)
      .set({ status: "applied", appliedAt: new Date(), appliedBy: actor, rev: rev + 1 })
      .where(and(eq(schema.importBatches.id, id), eq(schema.importBatches.status, "ready"), eq(schema.importBatches.rev, rev)))
      .returning();
    if (!batch) return null;

    const result: ImportResult = { created: [], restocked: [], movements: [], newSizeValueIds: [], pieces: 0 };

    // New sizes the admin chose to add.
    const newValue = new Map<string, { id: number; valueEn: string }>();
    const [{ maxSort }] = await tx
      .select({ maxSort: sql<number>`coalesce(max(${schema.attributeValues.sortOrder}), 0)::int` })
      .from(schema.attributeValues)
      .where(eq(schema.attributeValues.attributeId, sizeAttr.id));
    let sort = maxSort;
    for (const r of rows)
      for (const s of r.sizes)
        if (s.action === "new_size" && !newValue.has(s.key)) {
          const label = s.raw.trim().slice(0, 40);
          const [v] = await tx
            .insert(schema.attributeValues)
            .values({ attributeId: sizeAttr.id, valueAr: label, valueEn: label, sortOrder: ++sort })
            .returning({ id: schema.attributeValues.id, valueEn: schema.attributeValues.valueEn });
          newValue.set(s.key, v);
          result.newSizeValueIds.push(v.id);
        }

    const wasOut: number[] = [];
    for (const r of rows) {
      const it = r.item;
      let productId = r.product?.id;
      if (!productId) {
        const [p] = await tx
          .insert(schema.products)
          .values({
            slug: await uniqueSlug(tx, slugify(r.names.en || r.names.ar) || `product-${Date.now()}`),
            nameAr: r.names.ar,
            nameEn: r.names.en,
            price: money(it.price ?? 0),
            costPrice: it.cost !== null ? money(it.cost) : null,
            // Hidden until it has images: the admin publishes it from the product page.
            status: "draft",
          })
          .returning({ id: schema.products.id });
        productId = p.id;
        result.created.push({ productId, name: r.names.ar });
      } else {
        result.restocked.push({ productId, name: r.names.ar });
      }
      await tx.insert(schema.importProductKeys).values({ key: r.key, productId }).onConflictDoNothing();

      for (const s of r.sizes) {
        if (s.action === "skip" || s.qty <= 0) continue;
        const value = s.valueId ? { id: s.valueId, valueEn: s.label } : newValue.get(s.key);
        if (!value) continue;
        let variantId = s.variantId;
        if (!variantId) {
          const existing = await tx.query.productVariants.findMany({ where: eq(schema.productVariants.productId, productId), columns: { id: true }, with: { options: { columns: { attributeValueId: true } } } });
          variantId = existing.find((v) => v.options.length === 1 && v.options[0].attributeValueId === value.id)?.id ?? (await insertVariant(tx, productId, [value]));
        }
        const stockAfter = await moveStock(tx, { variantId, delta: s.qty, type: "purchase", unitCost: it.cost !== null ? money(it.cost) : null, note, userId: null });
        if (stockAfter === s.qty) wasOut.push(variantId);
        // moveStock doesn't return the movement id: ours is the newest for this variant
        // (the variant row is locked by moveStock's UPDATE until this transaction ends).
        const [m] = await tx.select({ id: schema.stockMovements.id }).from(schema.stockMovements).where(eq(schema.stockMovements.variantId, variantId)).orderBy(desc(schema.stockMovements.id)).limit(1);
        result.movements.push({ id: m.id, variantId, qty: s.qty });
        result.pieces += s.qty;
      }
    }
    const [saved] = await tx.update(schema.importBatches).set({ result }).where(eq(schema.importBatches.id, id)).returning();
    return { batch: saved, result, wasOut };
  });

  if (!outcome) return { ok: false, reason: "not_ready", batch: await getBatch(id) };
  invalidate("catalog");
  // Restocked sizes that were sold out: email the customers waiting for them (same as a purchase).
  await notifyBackInStock([...new Set(outcome.wasOut)]).catch((e) => console.error("[discord-import] back-in-stock:", e));
  return { ok: true, batch: outcome.batch, result: outcome.result };
}

/* ───────────────────────── Undo ───────────────────────── */

export type UndoOutcome = { ok: true } | { ok: false; reason: "not_applied" | "already" | "sold" | "stock_changed"; products?: string[] };

/**
 * Take the added pieces back out, only while none of them was sold: any sale of
 * an imported variant after the import blocks the undo. Each movement is reversed
 * with moveStock (revertsMovementId → logged). New products become archived.
 */
export async function undoBatch(id: number, actor: string): Promise<UndoOutcome> {
  const batch = await getBatch(id);
  if (!batch || batch.status !== "applied" || !batch.result) return { ok: false, reason: batch?.undoneAt ? "already" : "not_applied" };
  if (batch.undoneAt) return { ok: false, reason: "already" };
  const res = batch.result;

  const sm = schema.stockMovements;
  const sold: number[] = [];
  for (const m of res.movements) {
    const [s] = await db.select({ id: sm.id }).from(sm).where(and(eq(sm.variantId, m.variantId), eq(sm.type, "sale"), gt(sm.id, m.id))).limit(1);
    if (s) sold.push(m.variantId);
  }
  if (sold.length) {
    const names = await db.query.productVariants.findMany({ where: inArray(schema.productVariants.id, sold), columns: { sku: true }, with: { product: { columns: { nameAr: true } } } });
    return { ok: false, reason: "sold", products: [...new Set(names.map((n) => `${n.product.nameAr} (${n.sku})`))].slice(0, 10) };
  }

  try {
    const done = await db.transaction(async (tx) => {
      const [locked] = await tx
        .select({ id: schema.importBatches.id })
        .from(schema.importBatches)
        .where(and(eq(schema.importBatches.id, id), eq(schema.importBatches.status, "applied"), sql`${schema.importBatches.undoneAt} is null`))
        .for("update");
      if (!locked) return false;
      for (const m of res.movements) {
        await moveStock(tx, { variantId: m.variantId, delta: -m.qty, type: "adjustment", note: `Undo Discord import #${id}`, revertsMovementId: m.id, userId: null });
      }
      const created = res.created.map((c) => c.productId);
      if (created.length) {
        await tx.update(schema.products).set({ status: "archived" }).where(inArray(schema.products.id, created));
        await tx.delete(schema.importProductKeys).where(inArray(schema.importProductKeys.productId, created));
      }
      await tx.update(schema.importBatches).set({ undoneAt: new Date(), undoneBy: actor, status: "cancelled", rev: sql`${schema.importBatches.rev} + 1` }).where(eq(schema.importBatches.id, id));
      return true;
    });
    if (!done) return { ok: false, reason: "already" };
  } catch (e) {
    if (e instanceof OutOfStockError) return { ok: false, reason: "stock_changed" };
    throw e;
  }
  invalidate("catalog");
  return { ok: true };
}
