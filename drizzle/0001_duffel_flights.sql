ALTER TYPE "public"."data_origin" ADD VALUE 'test';--> statement-breakpoint
CREATE TABLE "flight_search_cache" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"search_key" text NOT NULL,
	"mode" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"ok" boolean NOT NULL,
	"error_code" text,
	"offers" jsonb,
	"offer_count" integer DEFAULT 0 NOT NULL,
	"searched_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "flight_search_cache_mode" CHECK ("flight_search_cache"."mode" IN ('test', 'live'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "flight_search_cache_key_window_uq" ON "flight_search_cache" USING btree ("provider","search_key","mode","window_start") WHERE ok;--> statement-breakpoint
CREATE INDEX "flight_search_cache_budget_idx" ON "flight_search_cache" USING btree ("provider","mode","searched_at");