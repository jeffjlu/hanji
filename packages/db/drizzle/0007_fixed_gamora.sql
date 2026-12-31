CREATE TABLE "text_doc" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"title_ja" text NOT NULL,
	"title_en" text NOT NULL,
	"unit_slug" text NOT NULL,
	"sentences" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"audio_url" text,
	"audio_urls" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"no_audio_reason" text,
	"machine_drafted" boolean DEFAULT true NOT NULL,
	"pipeline_coverage_count" integer NOT NULL,
	"word_count" integer NOT NULL,
	CONSTRAINT "text_doc_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE INDEX "text_doc_unit_slug_idx" ON "text_doc" USING btree ("unit_slug");