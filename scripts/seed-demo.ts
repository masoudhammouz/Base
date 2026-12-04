/**
 * Optional demo data so you can try the store right away:
 *   npm run seed:demo
 * Adds 2 categories (with size charts), 4 products with sizes/colors/stock
 * and placeholder images, a banner and a coupon (WELCOME10).
 * Delete them later from the admin panel.
 *
 * Writes test data, so it refuses to run unless ALLOW_SEED=1 is set on the
 * command line (never against a live store's database). ALLOW_SEED in .env
 * files is ignored on purpose:
 *   ALLOW_SEED=1 npm run seed:demo                 (bash)
 *   $env:ALLOW_SEED=1; npm run seed:demo           (PowerShell)
 */
import { databaseHost, shellEnv } from "./env";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "../src/db/schema";

// Checked before the pool is created: no connection is opened when refused.
if (shellEnv.ALLOW_SEED !== "1") {
  console.error(`Refused: seed:demo writes demo data to ${databaseHost()}. Set ALLOW_SEED=1 on the command line (not in .env) only for a dev/test database.`);
  process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool, { schema });

const topChart: schema.SizeChart = {
  columns: [
    { key: "chest", labelAr: "الصدر", labelEn: "Chest" },
    { key: "length", labelAr: "الطول", labelEn: "Length" },
  ],
  rows: [
    { size: "S", values: { chest: 96, length: 68 }, heightMin: 160, heightMax: 170, weightMin: 50, weightMax: 62 },
    { size: "M", values: { chest: 102, length: 70 }, heightMin: 168, heightMax: 176, weightMin: 62, weightMax: 72 },
    { size: "L", values: { chest: 108, length: 72 }, heightMin: 174, heightMax: 182, weightMin: 72, weightMax: 84 },
    { size: "XL", values: { chest: 114, length: 74 }, heightMin: 180, heightMax: 190, weightMin: 84, weightMax: 98 },
  ],
};

async function main() {
  const existing = await db.query.categories.findFirst({ where: eq(schema.categories.slug, "hoodies") });
  if (existing) {
    console.log("Demo data already exists — skipped.");
    return;
  }
  const values = await db.query.attributeValues.findMany({ with: { attribute: true } });
  const size = (v: string) => values.find((x) => x.attribute.code === "size" && x.valueEn === v)!;
  const color = (v: string) => values.find((x) => x.attribute.code === "color" && x.valueEn === v)!;

  const [hoodies] = await db
    .insert(schema.categories)
    .values({ slug: "hoodies", nameAr: "هوديز", nameEn: "Hoodies", sizeChart: topChart, sortOrder: 0, imageUrl: "https://picsum.photos/seed/hoodies/600/600" })
    .returning();
  const [pants] = await db
    .insert(schema.categories)
    .values({ slug: "pants", nameAr: "بناطيل", nameEn: "Pants", sizeChart: topChart, sortOrder: 1, imageUrl: "https://picsum.photos/seed/pants/600/600" })
    .returning();

  const products = [
    { slug: "classic-hoodie", nameAr: "هودي كلاسيك", nameEn: "Classic Hoodie", price: "120", compareAtPrice: "150", costPrice: "55", categoryId: hoodies.id, colors: ["Black", "Gray", "Navy"], featured: true },
    { slug: "oversized-hoodie", nameAr: "هودي أوفر سايز", nameEn: "Oversized Hoodie", price: "140", compareAtPrice: null, costPrice: "65", categoryId: hoodies.id, colors: ["Beige", "Black"], featured: true },
    { slug: "cargo-pants", nameAr: "بنطلون كارجو", nameEn: "Cargo Pants", price: "110", compareAtPrice: null, costPrice: "50", categoryId: pants.id, colors: ["Olive", "Black"], featured: false },
    { slug: "jogger-pants", nameAr: "بنطلون جوقر", nameEn: "Jogger Pants", price: "90", compareAtPrice: "110", costPrice: "40", categoryId: pants.id, colors: ["Gray", "Navy"], featured: true },
  ];

  for (const [pi, p] of products.entries()) {
    const [prod] = await db
      .insert(schema.products)
      .values({
        slug: p.slug,
        nameAr: p.nameAr,
        nameEn: p.nameEn,
        price: p.price,
        compareAtPrice: p.compareAtPrice,
        costPrice: p.costPrice,
        categoryId: p.categoryId,
        status: "active",
        isFeatured: p.featured,
        descriptionAr: "قماش قطني ناعم ومريح، مناسب للاستخدام اليومي. (منتج تجريبي)",
        descriptionEn: "Soft, comfortable cotton for everyday wear. (Demo product)",
        modelInfoAr: "الموديل طوله 180 سم ولابس L",
        modelInfoEn: "Model is 180 cm wearing L",
      })
      .returning();
    for (const [ci, c] of p.colors.entries()) {
      for (let k = 0; k < 2; k++) {
        await db.insert(schema.productImages).values({ productId: prod.id, url: `https://picsum.photos/seed/${p.slug}-${c}-${k}/900/1200`, attributeValueId: color(c).id, sortOrder: ci * 2 + k });
      }
      for (const [si, s] of ["S", "M", "L", "XL"].entries()) {
        const stock = (pi + ci + si) % 5 === 0 ? 0 : ((pi * 3 + ci * 2 + si) % 6) + 1;
        const [v] = await db.insert(schema.productVariants).values({ productId: prod.id, sku: `P${prod.id}-${c.toUpperCase().slice(0, 5)}-${s}`, stockQuantity: stock }).returning();
        await db.insert(schema.variantAttributeValues).values([
          { variantId: v.id, attributeValueId: color(c).id },
          { variantId: v.id, attributeValueId: size(s).id },
        ]);
        if (stock > 0) {
          await db.insert(schema.stockMovements).values({ variantId: v.id, type: "adjustment", quantity: stock, stockAfter: stock, note: "رصيد أولي (تجريبي)" });
        }
      }
    }
  }
  await db.insert(schema.banners).values({
    imageDesktop: "https://picsum.photos/seed/banner-wide/1920/820",
    imageMobile: "https://picsum.photos/seed/banner-tall/1080/1350",
    titleAr: "تشكيلة الشتاء",
    titleEn: "Winter collection",
    subtitleAr: "هوديز وبناطيل بأسعار مميزة",
    subtitleEn: "Hoodies & pants at great prices",
    linkUrl: "/c/hoodies",
  });
  await db.insert(schema.coupons).values({ code: "WELCOME10", type: "percent", value: "10" }).onConflictDoNothing();
  console.log("✓ Demo data added. Coupon: WELCOME10");
}

main()
  .catch((e) => {
    console.error("✗", e.message ?? e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
