ALTER TABLE "order_items" ADD COLUMN "size_assistant_used" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "size_recommended" varchar(20);--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "size_chart" jsonb;