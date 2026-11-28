CREATE TYPE "public"."stocktake_status" AS ENUM('open', 'closed');--> statement-breakpoint
CREATE TABLE "stocktake_product_checks" (
	"session_id" integer NOT NULL,
	"product_id" integer NOT NULL,
	"user_id" uuid,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stocktake_product_checks_session_id_product_id_pk" PRIMARY KEY("session_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "stocktake_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(120) NOT NULL,
	"status" "stocktake_status" DEFAULT 'open' NOT NULL,
	"user_id" uuid,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"note" text
);
--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "stocktake_session_id" integer;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "reverts_movement_id" integer;--> statement-breakpoint
ALTER TABLE "stocktake_product_checks" ADD CONSTRAINT "stocktake_product_checks_session_id_stocktake_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."stocktake_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stocktake_product_checks" ADD CONSTRAINT "stocktake_product_checks_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stocktake_product_checks" ADD CONSTRAINT "stocktake_product_checks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stocktake_sessions" ADD CONSTRAINT "stocktake_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "stocktake_one_open_idx" ON "stocktake_sessions" USING btree ("status") WHERE "stocktake_sessions"."status" = 'open';--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_stocktake_session_id_stocktake_sessions_id_fk" FOREIGN KEY ("stocktake_session_id") REFERENCES "public"."stocktake_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_movements_stocktake_idx" ON "stock_movements" USING btree ("stocktake_session_id","user_id","id");--> statement-breakpoint
CREATE INDEX "stock_movements_reverts_idx" ON "stock_movements" USING btree ("reverts_movement_id");