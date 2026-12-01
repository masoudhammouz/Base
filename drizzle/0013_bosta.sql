CREATE TABLE "bosta_areas" (
	"id" serial PRIMARY KEY NOT NULL,
	"bosta_id" integer NOT NULL,
	"name" varchar(200) NOT NULL,
	"code" varchar(60),
	"active" boolean DEFAULT true NOT NULL,
	"raw" jsonb,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bosta_areas_bosta_id_unique" UNIQUE("bosta_id")
);
--> statement-breakpoint
CREATE TABLE "bosta_location_map" (
	"id" serial PRIMARY KEY NOT NULL,
	"city" varchar(120) NOT NULL,
	"area" varchar(120) DEFAULT '' NOT NULL,
	"city_key" varchar(120) NOT NULL,
	"area_key" varchar(120) DEFAULT '' NOT NULL,
	"bosta_area_id" integer,
	"bosta_sub_area_id" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bosta_sub_areas" (
	"id" serial PRIMARY KEY NOT NULL,
	"bosta_id" integer NOT NULL,
	"area_bosta_id" integer NOT NULL,
	"name" varchar(200) NOT NULL,
	"code" varchar(60),
	"active" boolean DEFAULT true NOT NULL,
	"raw" jsonb,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bosta_sub_areas_bosta_id_unique" UNIQUE("bosta_id")
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "bosta_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "bosta_order_id" varchar(60);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "bosta_sequence" varchar(60);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "bosta_status" varchar(120);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "bosta_status_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "bosta_payload" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "bosta_location_map_key_idx" ON "bosta_location_map" USING btree ("city_key","area_key");--> statement-breakpoint
CREATE INDEX "bosta_sub_areas_area_idx" ON "bosta_sub_areas" USING btree ("area_bosta_id");--> statement-breakpoint
CREATE INDEX "orders_bosta_idx" ON "orders" USING btree ("bosta_order_id");