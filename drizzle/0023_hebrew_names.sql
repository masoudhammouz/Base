ALTER TABLE "categories" ADD COLUMN "name_he" varchar(160);--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "description_he" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "name_he" varchar(200);--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "description_he" text;