/**
 * Turn on sleeve length for a store: creates the variant attribute «الكم» /
 * "Sleeve" (code `sleeve`) with «نص كم» / "Short sleeve" (first = default) and
 * «كم طويل» / "Long sleeve". Nothing else changes: products without the
 * attribute count as short sleeve; the owner adds long sleeves per product in
 * admin (product → «أضف نسخة كم طويل»).
 *
 *   npx tsx --conditions=react-server scripts/sleeve-attribute.ts           → dry run (writes nothing)
 *   npx tsx --conditions=react-server scripts/sleeve-attribute.ts --apply   → write (idempotent)
 */
import "dotenv/config";
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ensureSleeve, planSleeve } from "@/lib/sleeve-db";

const apply = process.argv.includes("--apply");

(async () => {
  const host = (process.env.DATABASE_URL ?? "").match(/@([^/:]+)/)?.[1] ?? "?";
  console.log(`${apply ? "APPLY" : "DRY RUN — nothing written."}  DB host: ${host}\n`);

  const plan = await planSleeve();
  const attrs = await db.query.attributes.findMany({ orderBy: (a, { asc }) => [asc(a.sortOrder), asc(a.id)], with: { values: true } });
  console.log("Attributes now:");
  for (const a of attrs) console.log(`  ${a.sortOrder}  ${a.code.padEnd(8)} ${a.nameAr} / ${a.nameEn}  (${a.values.length} values)`);
  const [{ products, variants }] = await db
    .select({ products: sql<number>`count(distinct ${schema.productVariants.productId})::int`, variants: sql<number>`count(*)::int` })
    .from(schema.productVariants);

  console.log("\nChanges:");
  if (!plan.attribute && !plan.values.length) {
    console.log("  none — the sleeve attribute already exists with its values.");
    process.exit(0);
  }
  if (plan.attribute) console.log(`  + attribute  code=${plan.attribute.code}  «${plan.attribute.nameAr}» / "${plan.attribute.nameEn}"  sort_order=${plan.attribute.sortOrder} (after the others)`);
  for (const v of plan.values) console.log(`  + value      «${v.valueAr}» / "${v.valueEn}"`);
  console.log(`  products / variants: unchanged (${products} products, ${variants} variants stay as they are = short sleeve)`);
  console.log("  orders, stock, prices: unchanged");

  if (!apply) {
    console.log("\nTo write: --apply");
    process.exit(0);
  }
  const s = await db.transaction((tx) => ensureSleeve(tx));
  console.log(`\n✓ Done. Sleeve attribute #${s.attributeId}: short = #${s.short.id}, long = #${s.long.map((l) => l.id).join(", #")}`);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
