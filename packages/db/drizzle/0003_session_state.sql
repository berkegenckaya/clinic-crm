ALTER TABLE "app"."sessions" ADD COLUMN "mfa_verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."sessions" ADD COLUMN "active_clinic_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."platform_sessions" ADD COLUMN "mfa_verified" boolean DEFAULT false NOT NULL;