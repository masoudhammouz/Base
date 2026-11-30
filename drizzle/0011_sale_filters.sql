ALTER TABLE "sales" ADD COLUMN "collection_ids" integer[] DEFAULT '{}'::integer[] NOT NULL;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "sleeve" varchar(5);--> statement-breakpoint
-- Old scope → filters: keep only the list that scope used (the form could leave the other one filled).
UPDATE "sales" SET "product_ids" = '{}'::integer[] WHERE "scope" <> 'products';--> statement-breakpoint
UPDATE "sales" SET "category_ids" = '{}'::integer[] WHERE "scope" <> 'categories';--> statement-breakpoint
-- A categories/products sale with an empty list covered nothing; with filters an empty list means "whole store", so switch those off.
UPDATE "sales" SET "is_active" = false WHERE ("scope" = 'categories' AND cardinality("category_ids") = 0) OR ("scope" = 'products' AND cardinality("product_ids") = 0);
