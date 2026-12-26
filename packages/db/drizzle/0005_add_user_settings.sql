ALTER TABLE "app_user" ADD COLUMN "retention" double precision DEFAULT 0.9 NOT NULL;--> statement-breakpoint
ALTER TABLE "app_user" ADD COLUMN "new_per_day" integer DEFAULT 20 NOT NULL;--> statement-breakpoint
ALTER TABLE "app_user" ADD COLUMN "time_zone" text DEFAULT 'UTC' NOT NULL;--> statement-breakpoint
ALTER TABLE "app_user" ADD CONSTRAINT "app_user_retention_chk" CHECK ("app_user"."retention" between 0.70 and 0.97);--> statement-breakpoint
ALTER TABLE "app_user" ADD CONSTRAINT "app_user_new_per_day_chk" CHECK ("app_user"."new_per_day" between 0 and 200);