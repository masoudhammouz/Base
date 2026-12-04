ALTER TABLE "customers" ADD COLUMN "account_name" varchar(160);--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "account_linked_at" timestamp with time zone;