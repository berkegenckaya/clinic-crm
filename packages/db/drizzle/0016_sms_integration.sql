CREATE TABLE "app"."clinic_integrations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"provider" text NOT NULL,
	"username" text NOT NULL,
	"header" text NOT NULL,
	"secret" "bytea" NOT NULL,
	"is_enabled" boolean DEFAULT false NOT NULL,
	"verified_at" timestamp with time zone,
	"last_error" text,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clinic_integrations_clinic_id_kind_key" UNIQUE("clinic_id","kind"),
	CONSTRAINT "clinic_integrations_kind_check" CHECK ("app"."clinic_integrations"."kind" in ('sms')),
	CONSTRAINT "clinic_integrations_provider_check" CHECK ("app"."clinic_integrations"."provider" in ('netgsm'))
);
--> statement-breakpoint
ALTER TABLE "app"."clinic_integrations" ADD CONSTRAINT "clinic_integrations_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "app"."clinics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."clinic_integrations" ADD CONSTRAINT "clinic_integrations_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Hand-written (K-041): clinic settings data, tenant policy.
ALTER TABLE app.clinic_integrations ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.clinic_integrations FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY clinic_integrations_tenant ON app.clinic_integrations FOR ALL
  USING (clinic_id = app.current_clinic_id())
  WITH CHECK (clinic_id = app.current_clinic_id());--> statement-breakpoint
CREATE TRIGGER clinic_integrations_set_updated_at BEFORE UPDATE ON app.clinic_integrations
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
