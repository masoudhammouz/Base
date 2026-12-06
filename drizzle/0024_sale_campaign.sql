CREATE TABLE "sale_campaign" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"name_ar" varchar(60),
	"name_en" varchar(60),
	"name_he" varchar(60),
	"subtitle_ar" varchar(120),
	"subtitle_en" varchar(120),
	"subtitle_he" varchar(120),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sale_campaign_single_row" CHECK ("sale_campaign"."id" = 1)
);
