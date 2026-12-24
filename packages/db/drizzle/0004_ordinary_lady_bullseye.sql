ALTER TABLE "entry" ADD COLUMN "audio_url" text;--> statement-breakpoint
ALTER TABLE "entry" ADD COLUMN "audio_urls" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "entry" ADD COLUMN "no_audio_reason" text;