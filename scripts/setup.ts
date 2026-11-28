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
import "dotenv/config";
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
  const pool = new Pool({ connectionString: env("DATABASE_URL") });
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

  await pool.end();
  console.log("✓ Setup complete. Run `npm run dev` and open /ar/admin");
}

main().catch((e) => {
  console.error("✗ Setup failed:", e.message ?? e);
  if (e.cause) console.error("  Cause:", e.cause.message ?? e.cause);
  process.exit(1);
});
