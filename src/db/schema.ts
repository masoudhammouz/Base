/**
 * Database schema for the clothing store + warehouse.
 *
 * Conventions
 * - Every customer-facing text has an `Ar` and an `En` column.
 * - Money is numeric(10,2) and read as string to avoid float errors.
 * - Stock lives on VARIANTS (size × color), never on the product itself.
 * - Every stock change is recorded in `stock_movements` (audit trail).
 */
import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgSequence,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { DEFAULT_HOME_SECTIONS, type HomeSection } from "../lib/theme";
import type { Announcement, CountdownContent, HeroContent } from "../lib/home-content";
import type { ImportDraft, ImportResult } from "../lib/discord/import/types";

export type SizeChart = {
  /** Measurement columns, e.g. chest / length (cm). */
  columns: { key: string; labelAr: string; labelEn: string }[];
  /** One row per size: { size: "M", values: { chest: 104, length: 72 }, heightMin, heightMax, weightMin, weightMax } */
  rows: {
    size: string;
    values: Record<string, number | null>;
    heightMin?: number | null;
    heightMax?: number | null;
    weightMin?: number | null;
    weightMax?: number | null;
    /** Display only, e.g. "2–3" (kids charts). */
    age?: string | null;
  }[];
  /** Optional note shown under the chart and the size assistant result. */
  noteAr?: string | null;
  noteEn?: string | null;
};

const money = (name: string) => numeric(name, { precision: 10, scale: 2, mode: "string" });
const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/* ───────────────────────── Enums ───────────────────────── */

export const userRole = pgEnum("user_role", ["owner", "admin", "staff"]);
export const productStatus = pgEnum("product_status", ["draft", "active", "archived"]);
export const attributeType = pgEnum("attribute_type", ["select", "color"]);
export const stockMovementType = pgEnum("stock_movement_type", [
  "purchase", // goods received from a supplier
  "sale", // order confirmed
  "return", // customer returned goods
  "cancel", // order cancelled → stock restored
  "adjustment", // manual correction (count, damage, gift...)
]);
export const orderStatus = pgEnum("order_status", [
  "pending",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "returned",
]);
export const paymentMethod = pgEnum("payment_method", ["cod"]);
export const paymentStatus = pgEnum("payment_status", ["unpaid", "paid", "refunded"]);
export const orderSource = pgEnum("order_source", ["website", "instagram", "whatsapp", "other"]);
export const couponType = pgEnum("coupon_type", ["percent", "fixed", "free_shipping"]);
export const stocktakeStatus = pgEnum("stocktake_status", ["open", "closed"]);
export const saleDiscountType = pgEnum("sale_discount_type", ["percent", "fixed"]);

/* ───────────────────────── Store settings (single row) ───────────────────────── */

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  storeNameAr: varchar("store_name_ar", { length: 120 }).notNull().default("متجري"),
  storeNameEn: varchar("store_name_en", { length: 120 }).notNull().default("My Store"),
  taglineAr: varchar("tagline_ar", { length: 255 }),
  taglineEn: varchar("tagline_en", { length: 255 }),
  logoUrl: text("logo_url"),
  /** Favicon: full URL or a site path ("/custom/favicon.svg"). */
  faviconUrl: text("favicon_url"),
  /** Site-wide default share image (og:image) for pages without their own: full URL or a site path. */
  ogImageUrl: text("og_image_url"),
  primaryColor: varchar("primary_color", { length: 9 }).notNull().default("#111827"),
  accentColor: varchar("accent_color", { length: 9 }).notNull().default("#C2410C"),
  /** Look & colors (see src/lib/theme.ts). */
  fontFamily: varchar("font_family", { length: 40 }).notNull().default("IBM Plex Sans Arabic"),
  radius: varchar("radius", { length: 10 }).notNull().default("rounded"),
  homeSections: jsonb("home_sections").$type<HomeSection[]>().notNull().default(DEFAULT_HOME_SECTIONS),
  showSizeAssistant: boolean("show_size_assistant").notNull().default(true),
  /** Storefront color theme: "light" | "dark" | "system" (see src/lib/theme.ts). Base default: light only. */
  themeDefault: varchar("theme_default", { length: 10 }).notNull().default("light"),
  /** Show the light/dark toggle in the store header (the visitor's choice is kept in the `theme` cookie). */
  themeToggle: boolean("theme_toggle").notNull().default(false),
  /** Store-defined on/off options (keys declared in src/custom/options.ts). Missing keys use their default. */
  customOptions: jsonb("custom_options").$type<Record<string, boolean>>().notNull().default({}),
  /** Name of the collections filter on listings (e.g. "الموسم" / "Season"). Empty → "المجموعة" / "Collection". */
  collectionsLabelAr: varchar("collections_label_ar", { length: 60 }),
  collectionsLabelEn: varchar("collections_label_en", { length: 60 }),
  currencyCode: varchar("currency_code", { length: 3 }).notNull().default("ILS"),
  phone: varchar("phone", { length: 32 }),
  whatsapp: varchar("whatsapp", { length: 32 }),
  email: varchar("email", { length: 160 }),
  addressAr: text("address_ar"),
  addressEn: text("address_en"),
  instagramUrl: text("instagram_url"),
  facebookUrl: text("facebook_url"),
  tiktokUrl: text("tiktok_url"),
  lowStockThreshold: integer("low_stock_threshold").notNull().default(3),
  /** Legacy single announcement: still read while `announcements` is empty, and kept in sync with its first message. */
  announcementAr: varchar("announcement_ar", { length: 200 }),
  announcementEn: varchar("announcement_en", { length: 200 }),
  /** Home page content (admin → Home page; types in src/lib/home-content.ts). */
  announcements: jsonb("announcements").$type<Announcement[]>().notNull().default([]),
  announcementEnabled: boolean("announcement_enabled").notNull().default(true),
  hero: jsonb("hero").$type<Partial<HeroContent>>().notNull().default({}),
  /** Hand-picked products for the home "Featured" section, in display order (max 11). */
  featuredProductIds: integer("featured_product_ids").array().notNull().default(sql`'{}'::integer[]`),
  /** Hand-picked categories for the home categories section, in display order. */
  featuredCategoryIds: integer("featured_category_ids").array().notNull().default(sql`'{}'::integer[]`),
  countdown: jsonb("countdown").$type<Partial<CountdownContent>>().notNull().default({}),
  /** Days after delivery during which an exchange can be requested. */
  exchangeDays: integer("exchange_days").notNull().default(1),
  metaPixelId: varchar("meta_pixel_id", { length: 40 }),
  gaMeasurementId: varchar("ga_measurement_id", { length: 40 }),
  /** Which delivery company adapter is active: "manual" or a provider id. */
  shippingProvider: varchar("shipping_provider", { length: 40 }).notNull().default("manual"),
  /** Provider credentials / options (API key, account id...). Never sent to the browser. */
  shippingProviderConfig: jsonb("shipping_provider_config").$type<Record<string, string>>().notNull().default({}),
  updatedAt: timestamps.updatedAt,
}, (t) => [check("settings_single_row", sql`${t.id} = 1`)]);

/**
 * Link-preview text (WhatsApp, Facebook, Instagram…), single row. A side table, not
 * settings columns, so the store keeps working if code is deployed before the migration
 * (src/lib/settings.ts getShareSettings falls back to empty). Empty → store name / tagline.
 */
export const shareSettings = pgTable("share_settings", {
  id: integer("id").primaryKey().default(1),
  titleAr: varchar("title_ar", { length: 120 }),
  titleEn: varchar("title_en", { length: 120 }),
  descriptionAr: varchar("description_ar", { length: 300 }),
  descriptionEn: varchar("description_en", { length: 300 }),
  updatedAt: timestamps.updatedAt,
}, (t) => [check("share_settings_single_row", sql`${t.id} = 1`)]);

/**
 * Home sale campaign (admin → Home page), single row: sale badge/price on the home
 * category cards + the campaign banner. A side table like share_settings, so the store
 * keeps working before the migration (src/lib/sale-campaign.ts falls back to the defaults).
 * Empty name → the default ("عروض" / "Sale" / "מבצע"); empty subtitle → hidden.
 */
export const saleCampaign = pgTable("sale_campaign", {
  id: integer("id").primaryKey().default(1),
  enabled: boolean("enabled").notNull().default(true),
  nameAr: varchar("name_ar", { length: 60 }),
  nameEn: varchar("name_en", { length: 60 }),
  nameHe: varchar("name_he", { length: 60 }),
  subtitleAr: varchar("subtitle_ar", { length: 120 }),
  subtitleEn: varchar("subtitle_en", { length: 120 }),
  subtitleHe: varchar("subtitle_he", { length: 120 }),
  updatedAt: timestamps.updatedAt,
}, (t) => [check("sale_campaign_single_row", sql`${t.id} = 1`)]);

/* ───────────────────────── Admin users ───────────────────────── */

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 120 }).notNull(),
  email: varchar("email", { length: 160 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: userRole("role").notNull().default("staff"),
  isActive: boolean("is_active").notNull().default(true),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  /** Bumped on logout / password change: session cookies signed with an older value stop working. */
  sessionVersion: integer("session_version").notNull().default(0),
  ...timestamps,
});

/* ───────────────────────── Catalog ───────────────────────── */

export const categories = pgTable("categories", {
  id: serial("id").primaryKey(),
  parentId: integer("parent_id"),
  slug: varchar("slug", { length: 160 }).notNull().unique(),
  nameAr: varchar("name_ar", { length: 160 }).notNull(),
  nameEn: varchar("name_en", { length: 160 }).notNull(),
  descriptionAr: text("description_ar"),
  descriptionEn: text("description_en"),
  /** Optional Hebrew (storefront /he; empty → Arabic). */
  nameHe: varchar("name_he", { length: 160 }),
  descriptionHe: text("description_he"),
  imageUrl: text("image_url"),
  /** Optional accent color (#rrggbb) that store designs may use for this category. */
  accentColor: varchar("accent_color", { length: 9 }),
  /** Size guide + size-assistant ranges for products in this category. */
  sizeChart: jsonb("size_chart").$type<SizeChart>(),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
}, (t) => [index("categories_parent_idx").on(t.parentId)]);

/** Admin-defined attributes, e.g. Size, Color, Material. */
export const attributes = pgTable("attributes", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 60 }).notNull().unique(),
  nameAr: varchar("name_ar", { length: 120 }).notNull(),
  nameEn: varchar("name_en", { length: 120 }).notNull(),
  type: attributeType("type").notNull().default("select"),
  sortOrder: integer("sort_order").notNull().default(0),
});

/** Values of an attribute, e.g. S / M / L, or Black (#000). */
export const attributeValues = pgTable("attribute_values", {
  id: serial("id").primaryKey(),
  attributeId: integer("attribute_id").notNull().references(() => attributes.id, { onDelete: "cascade" }),
  valueAr: varchar("value_ar", { length: 120 }).notNull(),
  valueEn: varchar("value_en", { length: 120 }).notNull(),
  colorHex: varchar("color_hex", { length: 9 }),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [index("attribute_values_attr_idx").on(t.attributeId)]);

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  slug: varchar("slug", { length: 200 }).notNull().unique(),
  nameAr: varchar("name_ar", { length: 200 }).notNull(),
  nameEn: varchar("name_en", { length: 200 }).notNull(),
  descriptionAr: text("description_ar"),
  descriptionEn: text("description_en"),
  /** Optional Hebrew (storefront /he; empty → Arabic). */
  nameHe: varchar("name_he", { length: 200 }),
  descriptionHe: text("description_he"),
  categoryId: integer("category_id").references(() => categories.id, { onDelete: "set null" }),
  /** Default selling price; a variant can override it. */
  price: money("price").notNull(),
  /** Old price shown crossed-out (sale). */
  compareAtPrice: money("compare_at_price"),
  /** Default purchase cost; used for profit reports. */
  costPrice: money("cost_price"),
  status: productStatus("status").notNull().default("draft"),
  isFeatured: boolean("is_featured").notNull().default(false),
  /** e.g. "الموديل طوله 180 سم ولابس L" */
  modelInfoAr: varchar("model_info_ar", { length: 200 }),
  modelInfoEn: varchar("model_info_en", { length: 200 }),
  videoUrl: text("video_url"),
  /** Per-product size chart; overrides the category's (lookup: product → category → parent). */
  sizeChart: jsonb("size_chart").$type<SizeChart>(),
  /** Units sold (kept up to date by orders) — used for "best selling" sort. */
  salesCount: integer("sales_count").notNull().default(0),
  ...timestamps,
}, (t) => [
  index("products_category_idx").on(t.categoryId),
  index("products_status_idx").on(t.status, t.createdAt),
  index("products_status_price_idx").on(t.status, t.price),
]);

/**
 * Collections: groups that cut across categories (seasons, drops, campaigns).
 * A product has one category but can be in any number of collections.
 * Like categories, the store hides inactive collections and empty ones.
 */
export const collections = pgTable("collections", {
  id: serial("id").primaryKey(),
  slug: varchar("slug", { length: 160 }).notNull().unique(),
  nameAr: varchar("name_ar", { length: 160 }).notNull(),
  nameEn: varchar("name_en", { length: 160 }).notNull(),
  descriptionAr: text("description_ar"),
  descriptionEn: text("description_en"),
  imageUrl: text("image_url"),
  /** Optional accent color (#rrggbb) that store designs may use for this collection. */
  accentColor: varchar("accent_color", { length: 9 }),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
});

export const productCollections = pgTable("product_collections", {
  productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  collectionId: integer("collection_id").notNull().references(() => collections.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.productId, t.collectionId] }), index("product_collections_collection_idx").on(t.collectionId)]);

export const productImages = pgTable("product_images", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  altAr: varchar("alt_ar", { length: 200 }),
  altEn: varchar("alt_en", { length: 200 }),
  /** Optional: show this image when a specific color is selected. */
  attributeValueId: integer("attribute_value_id").references(() => attributeValues.id, { onDelete: "set null" }),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [index("product_images_product_idx").on(t.productId)]);

/** A sellable unit: one product in one size + one color. Stock lives here. */
export const productVariants = pgTable("product_variants", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  sku: varchar("sku", { length: 80 }).notNull().unique(),
  barcode: varchar("barcode", { length: 80 }),
  price: money("price"), // null → use product price
  costPrice: money("cost_price"), // null → use product cost
  stockQuantity: integer("stock_quantity").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
}, (t) => [
  index("variants_product_idx").on(t.productId),
  check("variants_stock_non_negative", sql`${t.stockQuantity} >= 0`),
]);

export const variantAttributeValues = pgTable("variant_attribute_values", {
  variantId: integer("variant_id").notNull().references(() => productVariants.id, { onDelete: "cascade" }),
  attributeValueId: integer("attribute_value_id").notNull().references(() => attributeValues.id, { onDelete: "restrict" }),
}, (t) => [primaryKey({ columns: [t.variantId, t.attributeValueId] })]);

/* ───────────────────────── Warehouse ───────────────────────── */

export const suppliers = pgTable("suppliers", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  phone: varchar("phone", { length: 32 }),
  country: varchar("country", { length: 80 }),
  notes: text("notes"),
  ...timestamps,
});

export const stockMovements = pgTable("stock_movements", {
  id: serial("id").primaryKey(),
  variantId: integer("variant_id").notNull().references(() => productVariants.id, { onDelete: "cascade" }),
  type: stockMovementType("type").notNull(),
  /** Signed: +10 received, -2 sold. */
  quantity: integer("quantity").notNull(),
  /** Stock level right after this movement (makes history easy to read). */
  stockAfter: integer("stock_after").notNull(),
  unitCost: money("unit_cost"),
  supplierId: integer("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
  orderId: integer("order_id").references(() => orders.id, { onDelete: "set null" }),
  note: text("note"),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  /** Set when the movement was made from the stocktake screen. */
  stocktakeSessionId: integer("stocktake_session_id").references(() => stocktakeSessions.id, { onDelete: "set null" }),
  /** Set on an "undo" movement: the movement it reverses. */
  revertsMovementId: integer("reverts_movement_id"),
  createdAt: timestamps.createdAt,
}, (t) => [
  index("stock_movements_variant_idx").on(t.variantId, t.createdAt),
  index("stock_movements_stocktake_idx").on(t.stocktakeSessionId, t.userId, t.id),
  index("stock_movements_reverts_idx").on(t.revertsMovementId),
]);

/** A stock count (الجرد). Only one session can be open at a time. */
export const stocktakeSessions = pgTable("stocktake_sessions", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  status: stocktakeStatus("status").notNull().default("open"),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  note: text("note"),
}, (t) => [uniqueIndex("stocktake_one_open_idx").on(t.status).where(sql`${t.status} = 'open'`)]);

/** "Counted ✓" marks per product in a session. */
export const stocktakeProductChecks = pgTable("stocktake_product_checks", {
  sessionId: integer("session_id").notNull().references(() => stocktakeSessions.id, { onDelete: "cascade" }),
  productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.sessionId, t.productId] })]);

export const purchases = pgTable("purchases", {
  id: serial("id").primaryKey(),
  supplierId: integer("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
  reference: varchar("reference", { length: 80 }),
  purchasedAt: timestamp("purchased_at", { withTimezone: true }).notNull().defaultNow(),
  note: text("note"),
  total: money("total").notNull().default("0"),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamps.createdAt,
});

export const purchaseItems = pgTable("purchase_items", {
  id: serial("id").primaryKey(),
  purchaseId: integer("purchase_id").notNull().references(() => purchases.id, { onDelete: "cascade" }),
  variantId: integer("variant_id").notNull().references(() => productVariants.id, { onDelete: "restrict" }),
  quantity: integer("quantity").notNull(),
  unitCost: money("unit_cost").notNull(),
}, (t) => [index("purchase_items_purchase_idx").on(t.purchaseId)]);

export const backInStockRequests = pgTable("back_in_stock_requests", {
  id: serial("id").primaryKey(),
  variantId: integer("variant_id").notNull().references(() => productVariants.id, { onDelete: "cascade" }),
  phone: varchar("phone", { length: 32 }),
  email: varchar("email", { length: 160 }),
  customerId: integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
  notifiedAt: timestamp("notified_at", { withTimezone: true }),
  createdAt: timestamps.createdAt,
}, (t) => [index("back_in_stock_variant_idx").on(t.variantId)]);

/* ───────────────────────── Content ───────────────────────── */

export const banners = pgTable("banners", {
  id: serial("id").primaryKey(),
  titleAr: varchar("title_ar", { length: 160 }),
  titleEn: varchar("title_en", { length: 160 }),
  subtitleAr: varchar("subtitle_ar", { length: 255 }),
  subtitleEn: varchar("subtitle_en", { length: 255 }),
  imageDesktop: text("image_desktop").notNull(),
  imageMobile: text("image_mobile"),
  linkUrl: text("link_url"),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  createdAt: timestamps.createdAt,
});

export const pages = pgTable("pages", {
  id: serial("id").primaryKey(),
  slug: varchar("slug", { length: 120 }).notNull().unique(),
  titleAr: varchar("title_ar", { length: 200 }).notNull(),
  titleEn: varchar("title_en", { length: 200 }).notNull(),
  bodyAr: text("body_ar").notNull().default(""),
  bodyEn: text("body_en").notNull().default(""),
  showInFooter: boolean("show_in_footer").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
});

/* ───────────────────────── Shipping ───────────────────────── */

export const shippingZones = pgTable("shipping_zones", {
  id: serial("id").primaryKey(),
  nameAr: varchar("name_ar", { length: 120 }).notNull(),
  nameEn: varchar("name_en", { length: 120 }).notNull(),
  price: money("price").notNull(),
  /** Order subtotal above which delivery is free (null = never free). */
  freeShippingThreshold: money("free_shipping_threshold"),
  estimatedDaysMin: integer("estimated_days_min"),
  estimatedDaysMax: integer("estimated_days_max"),
  /** The delivery company's own code/id for this area (for API integration). */
  providerZoneCode: varchar("provider_zone_code", { length: 80 }),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

/* ───────────────────────── Customers & orders ───────────────────────── */

export const orderNumberSeq = pgSequence("order_number_seq", { startWith: 100001 });

export const customers = pgTable("customers", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  /** Normalized phone (digits only, local format 05XXXXXXXX). */
  phone: varchar("phone", { length: 32 }).notNull().unique(),
  email: varchar("email", { length: 160 }).unique(),
  /** Null = guest customer (never registered). */
  passwordHash: text("password_hash"),
  isBlocked: boolean("is_blocked").notNull().default(false),
  blockReason: text("block_reason"),
  notes: text("notes"),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  /** Bumped on logout / password change: session cookies signed with an older value stop working. */
  sessionVersion: integer("session_version").notNull().default(0),
  /**
   * Name typed at registration, shown to the account holder. `name` stays what the admin
   * knows (a guest record keeps its order name: registering a phone doesn't reveal or change it).
   */
  accountName: varchar("account_name", { length: 160 }),
  /** When this record got a password. Notifications from before it (guest times) are not shown in the account. Null = older accounts: all shown. */
  accountLinkedAt: timestamp("account_linked_at", { withTimezone: true }),
  ...timestamps,
});

export const customerAddresses = pgTable("customer_addresses", {
  id: serial("id").primaryKey(),
  customerId: integer("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  label: varchar("label", { length: 60 }),
  shippingZoneId: integer("shipping_zone_id").references(() => shippingZones.id, { onDelete: "set null" }),
  city: varchar("city", { length: 120 }),
  /** Neighbourhood / area (الحي / المنطقة). Required at checkout; empty on orders placed before it existed. */
  area: varchar("area", { length: 120 }),
  /** Address details: street, building, landmark (older orders: the whole address text). */
  address: text("address").notNull(),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamps.createdAt,
}, (t) => [index("customer_addresses_customer_idx").on(t.customerId)]);

export const customerNotifications = pgTable("customer_notifications", {
  id: serial("id").primaryKey(),
  customerId: integer("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  titleAr: varchar("title_ar", { length: 200 }).notNull(),
  titleEn: varchar("title_en", { length: 200 }).notNull(),
  bodyAr: text("body_ar"),
  bodyEn: text("body_en"),
  orderId: integer("order_id").references(() => orders.id, { onDelete: "cascade" }),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamps.createdAt,
}, (t) => [index("customer_notifications_customer_idx").on(t.customerId, t.createdAt)]);

export const coupons = pgTable("coupons", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 40 }).notNull().unique(),
  type: couponType("type").notNull(),
  /** Percent (0-100) or fixed amount. Ignored for free_shipping. */
  value: money("value").notNull().default("0"),
  minOrderTotal: money("min_order_total"),
  maxUses: integer("max_uses"),
  /** Orders per phone number that may use this coupon (cancelled ones don't count). Null = unlimited. */
  maxUsesPerPhone: integer("max_uses_per_phone"),
  usedCount: integer("used_count").notNull().default(0),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  isActive: boolean("is_active").notNull().default(true),
  /** When on, the coupon only discounts items that are NOT in an automatic sale. */
  excludeSaleItems: boolean("exclude_sale_items").notNull().default(false),
  ...timestamps,
});

/**
 * Automatic discounts (no code needed). Prices are computed at request time
 * from the sales running "now" (src/lib/sales.ts). Never stacked: a product
 * gets the single biggest discount among the sales covering it.
 */
export const sales = pgTable("sales", {
  id: serial("id").primaryKey(),
  nameAr: varchar("name_ar", { length: 160 }).notNull(),
  nameEn: varchar("name_en", { length: 160 }).notNull(),
  type: saleDiscountType("type").notNull(),
  /** Percent (0-100) or fixed amount off each unit. */
  value: money("value").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
  /** null → runs until switched off. */
  endsAt: timestamp("ends_at", { withTimezone: true }),
  isActive: boolean("is_active").notNull().default(true),
  /*
   * What it covers (lib/sale-match.ts). Each list is a filter; an empty list =
   * not used. Any match inside one filter (OR), every used filter must match
   * (AND). No filter used = the whole store.
   */
  /** Categories (their sub-categories are included automatically). */
  categoryIds: integer("category_ids").array().notNull().default(sql`'{}'::integer[]`),
  /** Collections (seasons, drops…): products in any of them. */
  collectionIds: integer("collection_ids").array().notNull().default(sql`'{}'::integer[]`),
  /** Specific products. */
  productIds: integer("product_ids").array().notNull().default(sql`'{}'::integer[]`),
  /** "short" | "long" | null (both). Per variant; no sleeve value = short (lib/sleeve.ts). */
  sleeve: varchar("sleeve", { length: 5 }),
  excludedProductIds: integer("excluded_product_ids").array().notNull().default(sql`'{}'::integer[]`),
  /** Optional badge; empty → "-20%" / "-15₪". */
  badgeAr: varchar("badge_ar", { length: 40 }),
  badgeEn: varchar("badge_en", { length: 40 }),
  ...timestamps,
}, (t) => [index("sales_active_idx").on(t.isActive, t.endsAt)]);

export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  /** Human-friendly number shown to customers, e.g. 100245. */
  orderNumber: integer("order_number").notNull().unique().default(sql`nextval('order_number_seq')`),
  customerId: integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
  /**
   * The customer account that was signed in when the order was placed (null for guest,
   * manual and older orders). "My orders", notifications and emails use this, never the
   * phone match in customerId, so registering with someone's phone shows none of their orders.
   */
  accountCustomerId: integer("account_customer_id").references(() => customers.id, { onDelete: "set null" }),
  customerName: varchar("customer_name", { length: 160 }).notNull(),
  phone: varchar("phone", { length: 32 }).notNull(),
  altPhone: varchar("alt_phone", { length: 32 }),
  shippingZoneId: integer("shipping_zone_id").references(() => shippingZones.id, { onDelete: "set null" }),
  city: varchar("city", { length: 120 }),
  /** Neighbourhood / area (الحي / المنطقة). Required at checkout; empty on orders placed before it existed. */
  area: varchar("area", { length: 120 }),
  /** Address details: street, building, landmark (older orders: the whole address text). */
  address: text("address").notNull(),
  customerNote: text("customer_note"),
  internalNote: text("internal_note"),
  status: orderStatus("status").notNull().default("pending"),
  paymentMethod: paymentMethod("payment_method").notNull().default("cod"),
  paymentStatus: paymentStatus("payment_status").notNull().default("unpaid"),
  subtotal: money("subtotal").notNull(),
  shippingFee: money("shipping_fee").notNull().default("0"),
  discount: money("discount").notNull().default("0"),
  /** The coupon's part of `discount` (the rest is manual discount / exchange credit). */
  couponDiscount: money("coupon_discount").notNull().default("0"),
  total: money("total").notNull(),
  locale: varchar("locale", { length: 5 }).notNull().default("ar"),
  source: orderSource("source").notNull().default("website"),
  couponId: integer("coupon_id").references(() => coupons.id, { onDelete: "set null" }),
  couponCode: varchar("coupon_code", { length: 40 }),
  /** Set on exchange orders: the original order being exchanged. */
  exchangeOfOrderId: integer("exchange_of_order_id"),
  exchangeRequestedAt: timestamp("exchange_requested_at", { withTimezone: true }),
  exchangeRequestNote: text("exchange_request_note"),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  /** When the delivery company handed the collected cash to the store. */
  codCollectedAt: timestamp("cod_collected_at", { withTimezone: true }),
  /** Delivery-company integration fields. */
  shipmentProvider: varchar("shipment_provider", { length: 40 }),
  shipmentTrackingNumber: varchar("shipment_tracking_number", { length: 120 }),
  shipmentStatus: varchar("shipment_status", { length: 60 }),
  shipmentPayload: jsonb("shipment_payload"),
  /** Bosta (Olivery) integration (optional, src/lib/bosta). Set when sending starts; cleared if it fails. */
  bostaSentAt: timestamp("bosta_sent_at", { withTimezone: true }),
  /** Bosta's internal order ID (create_order → ID). */
  bostaOrderId: varchar("bosta_order_id", { length: 60 }),
  /** Bosta's sequence number, when returned. */
  bostaSequence: varchar("bosta_sequence", { length: 60 }),
  /** Raw Bosta status, e.g. "waiting". */
  bostaStatus: varchar("bosta_status", { length: 120 }),
  bostaStatusAt: timestamp("bosta_status_at", { withTimezone: true }),
  /** Last Bosta request/response (debugging). */
  bostaPayload: jsonb("bosta_payload"),
  /** Bosta area / sub-area chosen at checkout (Bosta's ids; plain values, no FK). */
  bostaAreaId: integer("bosta_area_id"),
  bostaSubAreaId: integer("bosta_sub_area_id"),
  /** Last failed send to Bosta (cleared on success). */
  bostaError: text("bosta_error"),
  bostaErrorAt: timestamp("bosta_error_at", { withTimezone: true }),
  ...timestamps,
}, (t) => [
  index("orders_status_idx").on(t.status, t.createdAt),
  index("orders_phone_idx").on(t.phone),
  index("orders_account_customer_idx").on(t.accountCustomerId, t.createdAt),
  uniqueIndex("orders_tracking_idx").on(t.shipmentProvider, t.shipmentTrackingNumber),
  index("orders_bosta_idx").on(t.bostaOrderId),
]);

export const orderItems = pgTable("order_items", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  variantId: integer("variant_id").references(() => productVariants.id, { onDelete: "set null" }),
  /** Snapshots so old orders stay correct after products change. */
  productNameAr: varchar("product_name_ar", { length: 200 }).notNull(),
  productNameEn: varchar("product_name_en", { length: 200 }).notNull(),
  variantLabelAr: varchar("variant_label_ar", { length: 200 }),
  variantLabelEn: varchar("variant_label_en", { length: 200 }),
  sku: varchar("sku", { length: 80 }).notNull(),
  /** Price charged per unit (after an automatic sale, before coupons). */
  unitPrice: money("unit_price").notNull(),
  /** Regular price before the sale; null on orders from before sales existed (= unitPrice). */
  originalUnitPrice: money("original_unit_price"),
  /** Sale snapshot: plain values (no FK) so editing/deleting a sale never changes past orders. */
  saleId: integer("sale_id"),
  saleNameAr: varchar("sale_name_ar", { length: 160 }),
  saleNameEn: varchar("sale_name_en", { length: 160 }),
  unitCost: money("unit_cost"),
  quantity: integer("quantity").notNull(),
  lineTotal: money("line_total").notNull(),
  /** The size assistant was used for this product before it was added to the cart. */
  sizeAssistantUsed: boolean("size_assistant_used").notNull().default(false),
  /** The size it recommended (may differ from the size bought). */
  sizeRecommended: varchar("size_recommended", { length: 20 }),
}, (t) => [index("order_items_order_idx").on(t.orderId), check("order_items_qty_positive", sql`${t.quantity} > 0`)]);

export const orderStatusHistory = pgTable("order_status_history", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  fromStatus: orderStatus("from_status"),
  toStatus: orderStatus("to_status").notNull(),
  note: text("note"),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamps.createdAt,
}, (t) => [index("order_status_history_order_idx").on(t.orderId)]);

/* ───────────────────────── Bosta (Olivery) delivery, optional ───────────────────────── */

/** Bosta areas, synced from /get_areas. Never deleted: missing ones become inactive. */
export const bostaAreas = pgTable("bosta_areas", {
  id: serial("id").primaryKey(),
  bostaId: integer("bosta_id").notNull().unique(),
  name: varchar("name", { length: 200 }).notNull(),
  code: varchar("code", { length: 60 }),
  active: boolean("active").notNull().default(true),
  /** Our delivery zone (price) for this Bosta area; null = not offered at checkout. */
  shippingZoneId: integer("shipping_zone_id").references(() => shippingZones.id, { onDelete: "set null" }),
  raw: jsonb("raw"),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Bosta sub-areas, synced from /get_sub_areas. */
export const bostaSubAreas = pgTable("bosta_sub_areas", {
  id: serial("id").primaryKey(),
  bostaId: integer("bosta_id").notNull().unique(),
  areaBostaId: integer("area_bosta_id").notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  code: varchar("code", { length: 60 }),
  active: boolean("active").notNull().default(true),
  raw: jsonb("raw"),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("bosta_sub_areas_area_idx").on(t.areaBostaId)]);

/**
 * Our checkout city / neighbourhood → Bosta area / sub-area.
 * area = "" is the city's default. Keys are lower(btrim()) of the texts.
 */
export const bostaLocationMap = pgTable("bosta_location_map", {
  id: serial("id").primaryKey(),
  city: varchar("city", { length: 120 }).notNull(),
  area: varchar("area", { length: 120 }).notNull().default(""),
  cityKey: varchar("city_key", { length: 120 }).notNull(),
  areaKey: varchar("area_key", { length: 120 }).notNull().default(""),
  bostaAreaId: integer("bosta_area_id"),
  bostaSubAreaId: integer("bosta_sub_area_id"),
  updatedAt: timestamps.updatedAt,
}, (t) => [uniqueIndex("bosta_location_map_key_idx").on(t.cityKey, t.areaKey)]);

/**
 * Rate limiting shared by every server instance (src/lib/rate-limit.ts).
 * key = "<bucket>:<ip>[:<email>]"; one fixed window per key. Expired rows are
 * reused on the next hit and cleaned up now and then.
 */
export const rateLimits = pgTable("rate_limits", {
  key: varchar("key", { length: 255 }).primaryKey(),
  count: integer("count").notNull().default(0),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});

/**
 * Every Bosta status seen → our order status (null = no change).
 * reviewed = false: new / unmapped (never changes an order).
 */
export const bostaStatusMap = pgTable("bosta_status_map", {
  bostaStatus: varchar("bosta_status", { length: 120 }).primaryKey(),
  orderStatus: orderStatus("order_status"),
  reviewed: boolean("reviewed").notNull().default(false),
  seenCount: integer("seen_count").notNull().default(0),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ───────────────────────── Discord (optional, src/lib/discord) ───────────────────────── */

/**
 * Where a history entry came from when it wasn't the admin panel (e.g. "discord")
 * and who did it there (Discord name + id). A side table, so order_status_history
 * itself never changes. One row per history entry at most.
 */
export const orderHistorySources = pgTable("order_history_sources", {
  historyId: integer("history_id").primaryKey().references(() => orderStatusHistory.id, { onDelete: "cascade" }),
  source: varchar("source", { length: 20 }).notNull(),
  actor: varchar("actor", { length: 160 }),
  createdAt: timestamps.createdAt,
});

export const importBatchStatus = pgEnum("import_batch_status", ["draft", "awaiting_answers", "ready", "applied", "cancelled"]);

/**
 * A supplier file read from Discord (/import). Nothing touches products until
 * "Confirm & add" (status ready → applied, once). Undo sets undoneAt.
 * rev goes up on every change, so a click on an older message is refused.
 */
export const importBatches = pgTable("import_batches", {
  id: serial("id").primaryKey(),
  status: importBatchStatus("status").notNull().default("draft"),
  rev: integer("rev").notNull().default(0),
  /** Who started it (Discord name + id). */
  createdBy: varchar("created_by", { length: 160 }),
  fileName: varchar("file_name", { length: 200 }),
  fileSize: integer("file_size"),
  note: text("note"),
  /** The file as text (values only), kept to re-read it after a correction. */
  sourceText: text("source_text"),
  data: jsonb("data").$type<ImportDraft>(),
  result: jsonb("result").$type<ImportResult>(),
  appliedAt: timestamp("applied_at", { withTimezone: true }),
  appliedBy: varchar("applied_by", { length: 160 }),
  undoneAt: timestamp("undone_at", { withTimezone: true }),
  undoneBy: varchar("undone_by", { length: 160 }),
  ...timestamps,
}, (t) => [index("import_batches_status_idx").on(t.status, t.createdAt)]);

/** Import match key (name + version + season) → product, so a re-import restocks instead of duplicating. */
export const importProductKeys = pgTable("import_product_keys", {
  key: varchar("key", { length: 400 }).primaryKey(),
  productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  createdAt: timestamps.createdAt,
}, (t) => [index("import_product_keys_product_idx").on(t.productId)]);

/* ───────────────────────── Relations ───────────────────────── */

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  parent: one(categories, { fields: [categories.parentId], references: [categories.id], relationName: "tree" }),
  children: many(categories, { relationName: "tree" }),
  products: many(products),
}));

export const attributesRelations = relations(attributes, ({ many }) => ({ values: many(attributeValues) }));
export const attributeValuesRelations = relations(attributeValues, ({ one }) => ({
  attribute: one(attributes, { fields: [attributeValues.attributeId], references: [attributes.id] }),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(categories, { fields: [products.categoryId], references: [categories.id] }),
  images: many(productImages),
  variants: many(productVariants),
  collections: many(productCollections),
}));

export const collectionsRelations = relations(collections, ({ many }) => ({ products: many(productCollections) }));
export const productCollectionsRelations = relations(productCollections, ({ one }) => ({
  product: one(products, { fields: [productCollections.productId], references: [products.id] }),
  collection: one(collections, { fields: [productCollections.collectionId], references: [collections.id] }),
}));

export const productImagesRelations = relations(productImages, ({ one }) => ({
  product: one(products, { fields: [productImages.productId], references: [products.id] }),
}));

export const productVariantsRelations = relations(productVariants, ({ one, many }) => ({
  product: one(products, { fields: [productVariants.productId], references: [products.id] }),
  options: many(variantAttributeValues),
  movements: many(stockMovements),
}));

export const variantAttributeValuesRelations = relations(variantAttributeValues, ({ one }) => ({
  variant: one(productVariants, { fields: [variantAttributeValues.variantId], references: [productVariants.id] }),
  value: one(attributeValues, { fields: [variantAttributeValues.attributeValueId], references: [attributeValues.id] }),
}));

export const stockMovementsRelations = relations(stockMovements, ({ one }) => ({
  variant: one(productVariants, { fields: [stockMovements.variantId], references: [productVariants.id] }),
  supplier: one(suppliers, { fields: [stockMovements.supplierId], references: [suppliers.id] }),
  order: one(orders, { fields: [stockMovements.orderId], references: [orders.id] }),
  user: one(users, { fields: [stockMovements.userId], references: [users.id] }),
  stocktakeSession: one(stocktakeSessions, { fields: [stockMovements.stocktakeSessionId], references: [stocktakeSessions.id] }),
}));

export const stocktakeSessionsRelations = relations(stocktakeSessions, ({ one, many }) => ({
  user: one(users, { fields: [stocktakeSessions.userId], references: [users.id] }),
  checks: many(stocktakeProductChecks),
}));
export const stocktakeProductChecksRelations = relations(stocktakeProductChecks, ({ one }) => ({
  session: one(stocktakeSessions, { fields: [stocktakeProductChecks.sessionId], references: [stocktakeSessions.id] }),
  product: one(products, { fields: [stocktakeProductChecks.productId], references: [products.id] }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, { fields: [orders.customerId], references: [customers.id] }),
  zone: one(shippingZones, { fields: [orders.shippingZoneId], references: [shippingZones.id] }),
  items: many(orderItems),
  history: many(orderStatusHistory),
  coupon: one(coupons, { fields: [orders.couponId], references: [coupons.id] }),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  variant: one(productVariants, { fields: [orderItems.variantId], references: [productVariants.id] }),
}));

export const orderStatusHistoryRelations = relations(orderStatusHistory, ({ one }) => ({
  order: one(orders, { fields: [orderStatusHistory.orderId], references: [orders.id] }),
}));

export const customersRelations = relations(customers, ({ many }) => ({
  orders: many(orders),
  addresses: many(customerAddresses),
  notifications: many(customerNotifications),
}));

export const purchasesRelations = relations(purchases, ({ one, many }) => ({
  supplier: one(suppliers, { fields: [purchases.supplierId], references: [suppliers.id] }),
  items: many(purchaseItems),
}));
export const purchaseItemsRelations = relations(purchaseItems, ({ one }) => ({
  purchase: one(purchases, { fields: [purchaseItems.purchaseId], references: [purchases.id] }),
  variant: one(productVariants, { fields: [purchaseItems.variantId], references: [productVariants.id] }),
}));
export const customerAddressesRelations = relations(customerAddresses, ({ one }) => ({
  customer: one(customers, { fields: [customerAddresses.customerId], references: [customers.id] }),
  zone: one(shippingZones, { fields: [customerAddresses.shippingZoneId], references: [shippingZones.id] }),
}));
export const backInStockRequestsRelations = relations(backInStockRequests, ({ one }) => ({
  variant: one(productVariants, { fields: [backInStockRequests.variantId], references: [productVariants.id] }),
}));

export type Settings = typeof settings.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Collection = typeof collections.$inferSelect;
export type Product = typeof products.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type Sale = typeof sales.$inferSelect;
export type User = typeof users.$inferSelect;
