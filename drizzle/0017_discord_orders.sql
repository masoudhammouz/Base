CREATE TABLE "order_history_sources" (
	"history_id" integer PRIMARY KEY NOT NULL,
	"source" varchar(20) NOT NULL,
	"actor" varchar(160),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "order_history_sources" ADD CONSTRAINT "order_history_sources_history_id_order_status_history_id_fk" FOREIGN KEY ("history_id") REFERENCES "public"."order_status_history"("id") ON DELETE cascade ON UPDATE no action;