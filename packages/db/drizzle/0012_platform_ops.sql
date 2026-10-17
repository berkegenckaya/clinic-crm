CREATE TABLE "app"."announcements" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"level" text DEFAULT 'info' NOT NULL,
	"clinic_ids" uuid[],
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "announcements_level_check" CHECK ("app"."announcements"."level" in ('info', 'warning', 'maintenance')),
	CONSTRAINT "announcements_period_check" CHECK ("app"."announcements"."ends_at" is null or "app"."announcements"."ends_at" > "app"."announcements"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "app"."clinic_accounts" (
	"clinic_id" uuid PRIMARY KEY NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"ai_monthly_tokens" integer,
	"ai_bonus_tokens" integer DEFAULT 0 NOT NULL,
	"ai_bonus_month" text,
	"features" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."clinic_notes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"author_id" uuid,
	"body" text NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."announcements" ADD CONSTRAINT "announcements_created_by_platform_admins_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."platform_admins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."clinic_accounts" ADD CONSTRAINT "clinic_accounts_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "app"."clinics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."clinic_notes" ADD CONSTRAINT "clinic_notes_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "app"."clinics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."clinic_notes" ADD CONSTRAINT "clinic_notes_author_id_platform_admins_id_fk" FOREIGN KEY ("author_id") REFERENCES "app"."platform_admins"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "announcements_starts_at_idx" ON "app"."announcements" USING btree ("starts_at");--> statement-breakpoint
CREATE INDEX "clinic_notes_clinic_id_idx" ON "app"."clinic_notes" USING btree ("clinic_id","created_at");--> statement-breakpoint
-- Hand-written (K-034). clinic_accounts: the clinic reads its own row (quota,
-- switched-off modules); only the platform writes. Notes are platform only.
ALTER TABLE app.clinic_accounts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.clinic_accounts FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY clinic_accounts_select ON app.clinic_accounts FOR SELECT
  USING (clinic_id = app.current_clinic_id() OR app.current_actor_type() = 'platform');--> statement-breakpoint
CREATE POLICY clinic_accounts_insert ON app.clinic_accounts FOR INSERT
  WITH CHECK (app.current_actor_type() = 'platform');--> statement-breakpoint
CREATE POLICY clinic_accounts_update ON app.clinic_accounts FOR UPDATE
  USING (app.current_actor_type() = 'platform')
  WITH CHECK (app.current_actor_type() = 'platform');--> statement-breakpoint
ALTER TABLE app.clinic_notes ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.clinic_notes FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY clinic_notes_platform ON app.clinic_notes FOR ALL
  USING (app.current_actor_type() = 'platform')
  WITH CHECK (app.current_actor_type() = 'platform');--> statement-breakpoint
-- Clinic staff see only announcements running now and aimed at their clinic.
ALTER TABLE app.announcements ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.announcements FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY announcements_select ON app.announcements FOR SELECT USING (
  app.current_actor_type() = 'platform'
  OR (app.current_actor_type() = 'user'
      AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now())
      AND (clinic_ids IS NULL OR app.current_clinic_id() = ANY (clinic_ids)))
);--> statement-breakpoint
CREATE POLICY announcements_write ON app.announcements FOR ALL
  USING (app.current_actor_type() = 'platform')
  WITH CHECK (app.current_actor_type() = 'platform');--> statement-breakpoint
CREATE TRIGGER clinic_accounts_set_updated_at BEFORE UPDATE ON app.clinic_accounts
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
-- System health page: the API role has no access to the drizzle schema.
CREATE FUNCTION app.migration_status() RETURNS TABLE (applied int, last_applied_at bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
AS $$
  SELECT count(*)::int, max(created_at)::bigint FROM drizzle.__drizzle_migrations
$$;
