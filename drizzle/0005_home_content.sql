ALTER TABLE "settings" ALTER COLUMN "home_sections" SET DEFAULT '[{"key":"hero","enabled":true},{"key":"banners","enabled":true},{"key":"countdown","enabled":true},{"key":"trust-bar","enabled":true},{"key":"categories","enabled":true},{"key":"new","enabled":true},{"key":"featured","enabled":true},{"key":"best","enabled":true}]'::jsonb;--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "accent_color" varchar(9);--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "announcements" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "announcement_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "hero" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "featured_product_ids" integer[] DEFAULT '{}'::integer[] NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "featured_category_ids" integer[] DEFAULT '{}'::integer[] NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "countdown" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
-- Move the old single announcement into the first message of the new list.
UPDATE "settings" SET "announcements" = jsonb_build_array(jsonb_build_object('ar', coalesce("announcement_ar", ''), 'en', coalesce("announcement_en", '')))
WHERE "announcements" = '[]'::jsonb AND (coalesce("announcement_ar", '') <> '' OR coalesce("announcement_en", '') <> '');
