/**
 * One-command setup for a new store copy:
 *   npm run setup
 *
 * 1. Applies all database migrations.
 * 2. Creates the settings row (store name from .env).
 * 3. Creates default attributes (Size, Color) with common values.
 * 4. Creates the first owner account from SETUP_ADMIN_* in .env.
 *
 * Safe to run again: it never overwrites existing data.
 */
import { databaseHost, directDatabaseUrl } from "./env";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { eq } from "drizzle-orm";
import { Pool } from "pg";
import bcrypt from "bcryptjs";
import * as schema from "../src/db/schema";

const env = (k: string, fallback?: string) => {
  const v = process.env[k] ?? fallback;
  if (v === undefined) throw new Error(`Missing ${k} in .env`);
  return v;
};

async function main() {
  // Migrations use the direct connection (scripts/env.ts), not the pooler.
  const url = directDatabaseUrl();
  console.log(`→ Database: ${databaseHost(url)}`);
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool, { schema });

  console.log("→ Running migrations…");
  await migrate(db, { migrationsFolder: "./drizzle" });

  console.log("→ Store settings…");
  await db
    .insert(schema.settings)
    .values({
      id: 1,
      storeNameAr: env("SETUP_STORE_NAME_AR", "متجري"),
      storeNameEn: env("SETUP_STORE_NAME_EN", "My Store"),
    })
    .onConflictDoNothing();

  console.log("→ Default attributes (size, color)…");
  const existing = await db.query.attributes.findMany();
  if (existing.length === 0) {
    const [size] = await db
      .insert(schema.attributes)
      .values({ code: "size", nameAr: "المقاس", nameEn: "Size", type: "select", sortOrder: 1 })
      .returning();
    const sizes = ["XS", "S", "M", "L", "XL", "XXL", "3XL"];
    await db.insert(schema.attributeValues).values(
      sizes.map((v, i) => ({ attributeId: size.id, valueAr: v, valueEn: v, sortOrder: i })),
    );

    const [color] = await db
      .insert(schema.attributes)
      .values({ code: "color", nameAr: "اللون", nameEn: "Color", type: "color", sortOrder: 2 })
      .returning();
    const colors: [string, string, string][] = [
      ["أسود", "Black", "#000000"],
      ["أبيض", "White", "#FFFFFF"],
      ["رمادي", "Gray", "#9CA3AF"],
      ["كحلي", "Navy", "#1E3A5F"],
      ["بيج", "Beige", "#D6C7A1"],
      ["زيتي", "Olive", "#556B2F"],
      ["بني", "Brown", "#6B4423"],
    ];
    await db.insert(schema.attributeValues).values(
      colors.map(([ar, en, hex], i) => ({ attributeId: color.id, valueAr: ar, valueEn: en, colorHex: hex, sortOrder: i })),
    );
  }

  console.log("→ Shipping zones…");
  const zones = await db.query.shippingZones.findMany();
  if (zones.length === 0) {
    await db.insert(schema.shippingZones).values([
      { nameAr: "الضفة الغربية", nameEn: "West Bank", price: "20", estimatedDaysMin: 1, estimatedDaysMax: 3, sortOrder: 0 },
      { nameAr: "القدس", nameEn: "Jerusalem", price: "30", estimatedDaysMin: 2, estimatedDaysMax: 4, sortOrder: 1 },
      { nameAr: "الداخل", nameEn: "48 Areas", price: "70", estimatedDaysMin: 2, estimatedDaysMax: 5, sortOrder: 2 },
    ]);
  }

  console.log("→ Default pages…");
  const pages = await db.query.pages.findMany();
  if (pages.length === 0) {
    await db.insert(schema.pages).values([
      {
        slug: "about",
        titleAr: "من نحن",
        titleEn: "About us",
        bodyAr: "اكتب هون قصة متجرك من لوحة التحكم ← الصفحات.",
        bodyEn: "Write your store's story from Admin → Pages.",
        sortOrder: 0,
      },
      {
        slug: "exchange-policy",
        titleAr: "سياسة التبديل",
        titleEn: "Exchange policy",
        bodyAr: "• بتقدر تبدّل المقاس إذا بلّغتنا خلال يوم واحد من استلام الطلب.\n• ما في إرجاع مصاري.\n• تكلفة توصيل التبديل على الزبون.\n• لازم تكون القطعة بحالتها الأصلية.",
        bodyEn: "• You can exchange the size if you tell us within 1 day of delivery.\n• No refunds.\n• Exchange delivery is paid by the customer.\n• Items must be in original condition.",
        sortOrder: 1,
      },
      {
        slug: "delivery",
        titleAr: "التوصيل",
        titleEn: "Delivery",
        bodyAr: "نوصّل لكل مناطق الضفة والقدس والداخل. الدفع نقداً عند الاستلام.\nالضفة: 20 ₪ — القدس: 30 ₪ — الداخل: 70 ₪",
        bodyEn: "We deliver to the West Bank, Jerusalem and 48 areas. Cash on delivery.\nWest Bank: 20 ₪ — Jerusalem: 30 ₪ — 48 areas: 70 ₪",
        sortOrder: 2,
      },
      {
        slug: "contact",
        titleAr: "تواصل معنا",
        titleEn: "Contact us",
        bodyAr: "راسلنا على واتساب أو إنستغرام وبنرد عليك بأسرع وقت.",
        bodyEn: "Message us on WhatsApp or Instagram and we'll get back to you quickly.",
        sortOrder: 3,
      },
    ]);
  }

  if (!process.env.SETUP_ADMIN_EMAIL?.trim() || !process.env.SETUP_ADMIN_PASSWORD) {
    // Not needed once the owner exists (and the password should be removed from .env after the first run).
    console.log("→ Owner account: skipped, SETUP_ADMIN_* not set");
  } else {
    console.log("→ Owner account…");
    const email = env("SETUP_ADMIN_EMAIL").toLowerCase().trim();
    const found = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
    if (found) {
      console.log(`  ${email} already exists — skipped.`);
    } else {
      const password = env("SETUP_ADMIN_PASSWORD");
      if (password.length < 8 || password === "change-me-now") {
        throw new Error("Set a real SETUP_ADMIN_PASSWORD (8+ chars) in .env");
      }
      await db.insert(schema.users).values({
        name: env("SETUP_ADMIN_NAME", "Owner"),
        email,
        passwordHash: await bcrypt.hash(password, 12),
        role: "owner",
      });
      console.log(`  Created owner ${email}. Remove SETUP_ADMIN_PASSWORD from .env now.`);
    }
  }

  await pool.end();
  console.log("✓ Setup complete. Run `npm run dev` and open /ar/admin");
}

main().catch((e) => {
  console.error("✗ Setup failed:", e.message ?? e);
  if (e.cause) console.error("  Cause:", e.cause.message ?? e.cause);
  process.exit(1);
});
