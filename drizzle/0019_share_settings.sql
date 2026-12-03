CREATE TABLE "share_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"title_ar" varchar(120),
	"title_en" varchar(120),
	"description_ar" varchar(300),
	"description_en" varchar(300),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_settings_single_row" CHECK ("share_settings"."id" = 1)
);
