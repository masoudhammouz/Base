/**
 * Import a supplier order from a JSON file (see data/virex-2026-11-18.json).
 *
 *   npm run import:order -- data/<file>.json            → step 1: catalog
 *   npm run import:order -- data/<file>.json --receive  → step 2: goods arrived
 *
 * Step 1 upserts colors, categories, products (draft) and variants (stock 0).
 *   Safe to run again — never duplicates.
 * Step 2 creates ONE purchase receipt for the supplier and adds stock for every
 *   line. Refuses to run twice for the same reference.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq, inArray, sql } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "../src/db/schema";

/* ───────────── Input format ───────────── */

type SizeCode = string;
type OrderFile = {
  supplier: string;
  reference: string;
  egpPerIls: number;
  shippingPerPieceIls: number;
  colors: { code: string; en: string; ar: string; hex: string }[];
  categories: { slug: string; ar: string; en: string; sort: number }[];
  products: {
    slug: string;
    skuPrefix: string;
    category: string;
    nameAr: string;
    nameEn: string;
    descriptionAr?: string;
    descriptionEn?: string;
    sellPrice: number;
    unitCostEGP: number;
    /** colorCode → size → quantity */
    /** Sizes this product comes in (variants are created for each). Default S/M/L/XL. */
    sizes?: SizeCode[];
    lines: Record<string, Record<SizeCode, number>>;
  }[];
};

const DEFAULT_SIZES: SizeCode[] = ["S", "M", "L", "XL"];
const sizesOf = (p: OrderFile["products"][number]) => p.sizes ?? DEFAULT_SIZES;

/* ───────────── DB ───────────── */

if (!process.env.DATABASE_URL) throw new Error("Missing DATABASE_URL in .env");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool, { schema });
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const round2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number) => round2(n).toFixed(2);

/** Copy of moveStock() from src/lib/inventory.ts (that file is server-only). */
async function moveStock(
  tx: Tx,
  m: { variantId: number; delta: number; type: "purchase"; unitCost: string; supplierId: number; note: string },
) {
  const v = schema.productVariants;
  const [row] = await tx
    .update(v)
    .set({ stockQuantity: sql`${v.stockQuantity} + ${m.delta}` })
    .where(and(eq(v.id, m.variantId), sql`${v.stockQuantity} + ${m.delta} >= 0`))
    .returning({ stock: v.stockQuantity });
  if (!row) throw new Error(`Stock would go negative for variant ${m.variantId}`);
  await tx.insert(schema.stockMovements).values({
    variantId: m.variantId,
    type: m.type,
    quantity: m.delta,
    stockAfter: row.stock,
    unitCost: m.unitCost,
    supplierId: m.supplierId,
    note: m.note,
  });
  return row.stock;
}

/* ───────────── Helpers ───────────── */

function validate(o: OrderFile) {
  const colorCodes = new Set(o.colors.map((c) => c.code));
  const catSlugs = new Set(o.categories.map((c) => c.slug));
  const errors: string[] = [];
  for (const p of o.products) {
    if (!catSlugs.has(p.category)) errors.push(`${p.slug}: unknown category "${p.category}"`);
    for (const [color, sizes] of Object.entries(p.lines)) {
      if (!colorCodes.has(color)) errors.push(`${p.slug}: unknown color code "${color}"`);
      for (const [size, qty] of Object.entries(sizes)) {
        if (!sizesOf(p).includes(size))
          errors.push(`${p.slug}/${color}: size "${size}" is not in this product's sizes [${sizesOf(p).join(", ")}]`);
        if (!Number.isInteger(qty) || qty < 0) errors.push(`${p.slug}/${color}/${size}: bad quantity ${qty}`);
      }
    }
  }
  if (errors.length) throw new Error("Invalid order file:\n  " + errors.join("\n  "));
}

const unitCostIls = (o: OrderFile, p: OrderFile["products"][number]) =>
  round2(p.unitCostEGP / o.egpPerIls + o.shippingPerPieceIls);

async function attributeId(tx: Tx, code: string) {
  const a = await tx.query.attributes.findFirst({ where: eq(schema.attributes.code, code) });
  if (!a) throw new Error(`Attribute "${code}" not found — run "npm run setup" first.`);
  return a.id;
}

/** Map of size code → attribute value id for every size used in the file (must already exist). */
async function sizeValueIds(tx: Tx, o: OrderFile) {
  const sizeAttr = await attributeId(tx, "size");
  const vals = await tx.query.attributeValues.findMany({ where: eq(schema.attributeValues.attributeId, sizeAttr) });
  const map = new Map<string, number>();
  for (const s of new Set(o.products.flatMap(sizesOf))) {
    const v = vals.find((x) => x.valueEn.toLowerCase() === s.toLowerCase());
    if (!v) throw new Error(`Size value "${s}" not found under attribute "size".`);
    map.set(s, v.id);
  }
  return map;
}

/** Find variant of `productId` having exactly this color + size value. */
async function findVariant(tx: Tx, productId: number, colorValueId: number, sizeValueId: number) {
  const vav = schema.variantAttributeValues;
  const rows = await tx
    .select({ id: schema.productVariants.id, sku: schema.productVariants.sku })
    .from(schema.productVariants)
    .innerJoin(vav, eq(vav.variantId, schema.productVariants.id))
    .where(and(eq(schema.productVariants.productId, productId), inArray(vav.attributeValueId, [colorValueId, sizeValueId])))
    .groupBy(schema.productVariants.id, schema.productVariants.sku)
    .having(sql`count(*) = 2`);
  return rows[0];
}

/* ───────────── Step 1: catalog ───────────── */

async function importCatalog(o: OrderFile) {
  return db.transaction(async (tx) => {
    // Colors
    const colorAttr = await attributeId(tx, "color");
    const existingColors = await tx.query.attributeValues.findMany({ where: eq(schema.attributeValues.attributeId, colorAttr) });
    let nextSort = existingColors.reduce((m, c) => Math.max(m, c.sortOrder), -1) + 1;
    const colorId = new Map<string, number>();
    let colorsCreated = 0;
    for (const c of o.colors) {
      const found = existingColors.find((x) => x.valueEn.trim().toLowerCase() === c.en.trim().toLowerCase());
      if (found) {
        colorId.set(c.code, found.id);
      } else {
        const [row] = await tx
          .insert(schema.attributeValues)
          .values({ attributeId: colorAttr, valueAr: c.ar, valueEn: c.en, colorHex: c.hex, sortOrder: nextSort++ })
          .returning({ id: schema.attributeValues.id });
        colorId.set(c.code, row.id);
        colorsCreated++;
      }
    }

    const sizeId = await sizeValueIds(tx, o);

    // Categories
    const categoryId = new Map<string, number>();
    for (const c of o.categories) {
      const [row] = await tx
        .insert(schema.categories)
        .values({ slug: c.slug, nameAr: c.ar, nameEn: c.en, sortOrder: c.sort })
        .onConflictDoUpdate({
          target: schema.categories.slug,
          set: { nameAr: c.ar, nameEn: c.en, sortOrder: c.sort, updatedAt: new Date() },
        })
        .returning({ id: schema.categories.id });
      categoryId.set(c.slug, row.id);
    }

    // Products + variants
    const summary: Record<string, string | number>[] = [];
    for (const p of o.products) {
      const cost = money(unitCostIls(o, p));
      const fields = {
        nameAr: p.nameAr,
        nameEn: p.nameEn,
        descriptionAr: p.descriptionAr ?? null,
        descriptionEn: p.descriptionEn ?? null,
        categoryId: categoryId.get(p.category)!,
        price: money(p.sellPrice),
        costPrice: cost,
      };
      const existing = await tx.query.products.findFirst({ where: eq(schema.products.slug, p.slug) });
      let productId: number;
      if (existing) {
        await tx.update(schema.products).set({ ...fields, updatedAt: new Date() }).where(eq(schema.products.id, existing.id));
        productId = existing.id;
      } else {
        const [row] = await tx
          .insert(schema.products)
          .values({ slug: p.slug, ...fields, status: "draft" })
          .returning({ id: schema.products.id });
        productId = row.id;
      }

      let created = 0;
      let already = 0;
      for (const colorCode of Object.keys(p.lines)) {
        const cId = colorId.get(colorCode)!;
        for (const size of sizesOf(p)) {
          const sId = sizeId.get(size)!;
          if (await findVariant(tx, productId, cId, sId)) {
            already++;
            continue;
          }
          const sku = `${p.skuPrefix}-${colorCode}-${size}`;
          const clash = await tx.query.productVariants.findFirst({ where: eq(schema.productVariants.sku, sku) });
          if (clash) throw new Error(`SKU ${sku} already used by another variant (id ${clash.id}, product ${clash.productId}).`);
          const [v] = await tx
            .insert(schema.productVariants)
            .values({ productId, sku, stockQuantity: 0 })
            .returning({ id: schema.productVariants.id });
          await tx.insert(schema.variantAttributeValues).values([
            { variantId: v.id, attributeValueId: cId },
            { variantId: v.id, attributeValueId: sId },
          ]);
          created++;
        }
      }
      summary.push({
        product: p.slug,
        status: existing ? `updated (${existing.status})` : "created (draft)",
        price: fields.price,
        costIls: cost,
        variantsCreated: created,
        variantsExisting: already,
      });
    }
    return { summary, colorsCreated };
  });
}

/* ───────────── Step 2: receive goods ───────────── */

async function receive(o: OrderFile) {
  return db.transaction(async (tx) => {
    const dup = await tx.query.purchases.findFirst({ where: eq(schema.purchases.reference, o.reference) });
    if (dup) return { alreadyReceived: dup.id } as const;

    let supplier = await tx.query.suppliers.findFirst({ where: sql`lower(${schema.suppliers.name}) = lower(${o.supplier})` });
    if (!supplier) {
      [supplier] = await tx.insert(schema.suppliers).values({ name: o.supplier }).returning();
    }

    const colorAttr = await attributeId(tx, "color");
    const colors = await tx.query.attributeValues.findMany({ where: eq(schema.attributeValues.attributeId, colorAttr) });
    const sizeId = await sizeValueIds(tx, o);

    // Resolve every line to a variant first, so nothing is written if one is missing.
    type Line = { product: string; sku: string; variantId: number; qty: number; unitCost: number };
    const lines: Line[] = [];
    for (const p of o.products) {
      const prod = await tx.query.products.findFirst({ where: eq(schema.products.slug, p.slug) });
      if (!prod) throw new Error(`Product "${p.slug}" not found — run step 1 first.`);
      const cost = unitCostIls(o, p);
      for (const [colorCode, sizes] of Object.entries(p.lines)) {
        const c = o.colors.find((x) => x.code === colorCode)!;
        const cv = colors.find((x) => x.valueEn.trim().toLowerCase() === c.en.trim().toLowerCase());
        if (!cv) throw new Error(`Color "${c.en}" not found — run step 1 first.`);
        for (const [size, qty] of Object.entries(sizes)) {
          if (qty <= 0) continue;
          const v = await findVariant(tx, prod.id, cv.id, sizeId.get(size)!);
          if (!v) throw new Error(`Variant ${p.slug} ${colorCode}/${size} not found — run step 1 first.`);
          lines.push({ product: p.slug, sku: v.sku, variantId: v.id, qty, unitCost: cost });
        }
      }
    }

    const total = lines.reduce((s, l) => s + l.qty * l.unitCost, 0);
    const [purchase] = await tx
      .insert(schema.purchases)
      .values({
        supplierId: supplier.id,
        reference: o.reference,
        purchasedAt: new Date(),
        note: `Imported from order file (EGP/ILS ${o.egpPerIls}, shipping ${o.shippingPerPieceIls} ILS/piece)`,
        total: money(total),
      })
      .returning({ id: schema.purchases.id });

    for (const l of lines) {
      await tx.insert(schema.purchaseItems).values({ purchaseId: purchase.id, variantId: l.variantId, quantity: l.qty, unitCost: money(l.unitCost) });
      await moveStock(tx, {
        variantId: l.variantId,
        delta: l.qty,
        type: "purchase",
        unitCost: money(l.unitCost),
        supplierId: supplier.id,
        note: `#${o.reference}`,
      });
    }

    const byProduct = new Map<string, { units: number; cost: number }>();
    for (const l of lines) {
      const r = byProduct.get(l.product) ?? { units: 0, cost: 0 };
      r.units += l.qty;
      r.cost += l.qty * l.unitCost;
      byProduct.set(l.product, r);
    }
    return {
      purchaseId: purchase.id,
      supplier: supplier.name,
      lineCount: lines.length,
      units: lines.reduce((s, l) => s + l.qty, 0),
      total,
      byProduct: [...byProduct].map(([product, r]) => ({ product, units: r.units, costIls: money(r.cost) })),
    } as const;
  });
}

/* ───────────── Main ───────────── */

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--"));
  const doReceive = args.includes("--receive");
  if (!file) throw new Error("Usage: npm run import:order -- <file.json> [--receive]");

  const order = JSON.parse(readFileSync(file, "utf8")) as OrderFile;
  validate(order);

  if (!doReceive) {
    console.log(`→ Step 1: importing catalog for ${order.reference}…`);
    const { summary, colorsCreated } = await importCatalog(order);
    console.log(`Colors created: ${colorsCreated} (of ${order.colors.length})`);
    console.log(`Categories upserted: ${order.categories.length}`);
    console.table(summary);
    const created = summary.reduce((s, r) => s + Number(r.variantsCreated), 0);
    const existing = summary.reduce((s, r) => s + Number(r.variantsExisting), 0);
    console.log(`Products: ${summary.length} · Variants created: ${created} · Variants existing: ${existing}`);
    console.log(`Done. All new products are drafts with stock 0. Run again with --receive when the goods arrive.`);
    return;
  }

  console.log(`→ Step 2: receiving goods for ${order.reference}…`);
  const r = await receive(order);
  if ("alreadyReceived" in r) {
    console.log(`Purchase with reference "${order.reference}" already exists (id ${r.alreadyReceived}). Nothing done.`);
    return;
  }
  console.table(r.byProduct);
  console.log(
    `Purchase #${r.purchaseId} · supplier ${r.supplier} · ${r.lineCount} lines · total units ${r.units} · total cost ${money(r.total)} ILS`,
  );
  console.log(`Done. Remember to set products to "active" in the admin when they're ready to sell.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
