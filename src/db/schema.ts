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

/* ───────────────────────── Store settings (single row) ───────────────────────── */

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  storeNameAr: varchar("store_name_ar", { length: 120 }).notNull().default("متجري"),
  storeNameEn: varchar("store_name_en", { length: 120 }).notNull().default("My Store"),
  taglineAr: varchar("tagline_ar", { length: 255 }),
  taglineEn: varchar("tagline_en", { length: 255 }),
  logoUrl: text("logo_url"),
  faviconUrl: text("favicon_url"),
  primaryColor: varchar("primary_color", { length: 9 }).notNull().default("#111827"),
  accentColor: varchar("accent_color", { length: 9 }).notNull().default("#C2410C"),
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
  /** Which delivery company adapter is active: "manual" or a provider id. */
  shippingProvider: varchar("shipping_provider", { length: 40 }).notNull().default("manual"),
  /** Provider credentials / options (API key, account id...). Never sent to the browser. */
  shippingProviderConfig: jsonb("shipping_provider_config").$type<Record<string, string>>().notNull().default({}),
  updatedAt: timestamps.updatedAt,
}, (t) => [check("settings_single_row", sql`${t.id} = 1`)]);

/* ───────────────────────── Admin users ───────────────────────── */

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 120 }).notNull(),
  email: varchar("email", { length: 160 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: userRole("role").notNull().default("staff"),
  isActive: boolean("is_active").notNull().default(true),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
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
  imageUrl: text("image_url"),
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
  categoryId: integer("category_id").references(() => categories.id, { onDelete: "set null" }),
  /** Default selling price; a variant can override it. */
  price: money("price").notNull(),
  /** Old price shown crossed-out (sale). */
  compareAtPrice: money("compare_at_price"),
  /** Default purchase cost; used for profit reports. */
  costPrice: money("cost_price"),
  status: productStatus("status").notNull().default("draft"),
  isFeatured: boolean("is_featured").notNull().default(false),
  ...timestamps,
}, (t) => [index("products_category_idx").on(t.categoryId), index("products_status_idx").on(t.status)]);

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
  createdAt: timestamps.createdAt,
}, (t) => [index("stock_movements_variant_idx").on(t.variantId, t.createdAt)]);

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
  phone: varchar("phone", { length: 32 }).notNull().unique(),
  email: varchar("email", { length: 160 }),
  notes: text("notes"),
  ...timestamps,
});

export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  /** Human-friendly number shown to customers, e.g. 100245. */
  orderNumber: integer("order_number").notNull().unique().default(sql`nextval('order_number_seq')`),
  customerId: integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
  customerName: varchar("customer_name", { length: 160 }).notNull(),
  phone: varchar("phone", { length: 32 }).notNull(),
  altPhone: varchar("alt_phone", { length: 32 }),
  shippingZoneId: integer("shipping_zone_id").references(() => shippingZones.id, { onDelete: "set null" }),
  city: varchar("city", { length: 120 }),
  address: text("address").notNull(),
  customerNote: text("customer_note"),
  internalNote: text("internal_note"),
  status: orderStatus("status").notNull().default("pending"),
  paymentMethod: paymentMethod("payment_method").notNull().default("cod"),
  paymentStatus: paymentStatus("payment_status").notNull().default("unpaid"),
  subtotal: money("subtotal").notNull(),
  shippingFee: money("shipping_fee").notNull().default("0"),
  discount: money("discount").notNull().default("0"),
  total: money("total").notNull(),
  locale: varchar("locale", { length: 5 }).notNull().default("ar"),
  /** Delivery-company integration fields. */
  shipmentProvider: varchar("shipment_provider", { length: 40 }),
  shipmentTrackingNumber: varchar("shipment_tracking_number", { length: 120 }),
  shipmentStatus: varchar("shipment_status", { length: 60 }),
  shipmentPayload: jsonb("shipment_payload"),
  ...timestamps,
}, (t) => [
  index("orders_status_idx").on(t.status, t.createdAt),
  index("orders_phone_idx").on(t.phone),
  uniqueIndex("orders_tracking_idx").on(t.shipmentProvider, t.shipmentTrackingNumber),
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
  unitPrice: money("unit_price").notNull(),
  unitCost: money("unit_cost"),
  quantity: integer("quantity").notNull(),
  lineTotal: money("line_total").notNull(),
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
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, { fields: [orders.customerId], references: [customers.id] }),
  zone: one(shippingZones, { fields: [orders.shippingZoneId], references: [shippingZones.id] }),
  items: many(orderItems),
  history: many(orderStatusHistory),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  variant: one(productVariants, { fields: [orderItems.variantId], references: [productVariants.id] }),
}));

export const orderStatusHistoryRelations = relations(orderStatusHistory, ({ one }) => ({
  order: one(orders, { fields: [orderStatusHistory.orderId], references: [orders.id] }),
}));

export const customersRelations = relations(customers, ({ many }) => ({ orders: many(orders) }));

export type Settings = typeof settings.$inferSelect;
export type User = typeof users.$inferSelect;
