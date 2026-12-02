CREATE TABLE "bosta_status_map" (
	"bosta_status" varchar(120) PRIMARY KEY NOT NULL,
	"order_status" "order_status",
	"reviewed" boolean DEFAULT false NOT NULL,
	"seen_count" integer DEFAULT 0 NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bosta_areas" ADD COLUMN "shipping_zone_id" integer;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "bosta_area_id" integer;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "bosta_sub_area_id" integer;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "bosta_error" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "bosta_error_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bosta_areas" ADD CONSTRAINT "bosta_areas_shipping_zone_id_shipping_zones_id_fk" FOREIGN KEY ("shipping_zone_id") REFERENCES "public"."shipping_zones"("id") ON DELETE set null ON UPDATE no action;