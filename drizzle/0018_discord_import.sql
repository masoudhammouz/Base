CREATE TYPE "public"."import_batch_status" AS ENUM('draft', 'awaiting_answers', 'ready', 'applied', 'cancelled');--> statement-breakpoint
CREATE TABLE "import_batches" (
	"id" serial PRIMARY KEY NOT NULL,
	"status" "import_batch_status" DEFAULT 'draft' NOT NULL,
	"rev" integer DEFAULT 0 NOT NULL,
	"created_by" varchar(160),
	"file_name" varchar(200),
	"file_size" integer,
	"note" text,
	"source_text" text,
	"data" jsonb,
	"result" jsonb,
	"applied_at" timestamp with time zone,
	"applied_by" varchar(160),
	"undone_at" timestamp with time zone,
	"undone_by" varchar(160),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "import_product_keys" (
	"key" varchar(400) PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "import_product_keys" ADD CONSTRAINT "import_product_keys_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "import_batches_status_idx" ON "import_batches" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "import_product_keys_product_idx" ON "import_product_keys" USING btree ("product_id");