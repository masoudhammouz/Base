ALTER TABLE "settings" ADD COLUMN "theme_default" varchar(10) DEFAULT 'light' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "theme_toggle" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "custom_options" jsonb DEFAULT '{}'::jsonb NOT NULL;