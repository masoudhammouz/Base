CREATE TYPE "public"."sale_discount_type" AS ENUM('percent', 'fixed');--> statement-breakpoint
CREATE TYPE "public"."sale_scope" AS ENUM('all', 'categories', 'products');--> statement-breakpoint
CREATE TABLE "sales" (
	"id" serial PRIMARY KEY NOT NULL,
	"name_ar" varchar(160) NOT NULL,
	"name_en" varchar(160) NOT NULL,
	"type" "sale_discount_type" NOT NULL,
	"value" numeric(10, 2) NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"is_active" boolean DEFAULT true NOT NULL,
	"scope" "sale_scope" DEFAULT 'all' NOT NULL,
	"category_ids" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"product_ids" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"excluded_product_ids" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"badge_ar" varchar(40),
	"badge_en" varchar(40),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "coupons" ADD COLUMN "exclude_sale_items" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "original_unit_price" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "sale_id" integer;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "sale_name_ar" varchar(160);--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "sale_name_en" varchar(160);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "coupon_discount" numeric(10, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
CREATE INDEX "sales_active_idx" ON "sales" USING btree ("is_active","ends_at");--> statement-breakpoint
CREATE INDEX "products_status_price_idx" ON "products" USING btree ("status","price");--> statement-breakpoint
-- Website orders only ever had coupon discounts, so their discount is exactly the coupon part.
UPDATE "orders" SET "coupon_discount" = "discount" WHERE "coupon_id" IS NOT NULL AND "source" = 'website';
