CREATE TABLE "app"."vaccinations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"vaccine_type_id" uuid,
	"name" text NOT NULL,
	"dose" smallint,
	"series_doses" smallint DEFAULT 1 NOT NULL,
	"given_on" date NOT NULL,
	"next_due_on" date,
	"lot_no" text,
	"manufacturer" text,
	"notes" text,
	"doctor_id" uuid,
	"plan_item_id" uuid,
	"superseded_by" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vaccinations_dose_check" CHECK ("app"."vaccinations"."dose" is null or "app"."vaccinations"."dose" between 1 and "app"."vaccinations"."series_doses"),
	CONSTRAINT "vaccinations_next_due_check" CHECK ("app"."vaccinations"."next_due_on" is null or "app"."vaccinations"."next_due_on" > "app"."vaccinations"."given_on")
);
--> statement-breakpoint
CREATE TABLE "app"."vaccine_types" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"name" text NOT NULL,
	"species" text[] DEFAULT '{}'::text[] NOT NULL,
	"series_doses" smallint DEFAULT 1 NOT NULL,
	"series_interval_days" integer,
	"booster_days" integer,
	"catalog_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vaccine_types_clinic_id_id_key" UNIQUE("clinic_id","id"),
	CONSTRAINT "vaccine_types_series_doses_check" CHECK ("app"."vaccine_types"."series_doses" between 1 and 6),
	CONSTRAINT "vaccine_types_series_interval_check" CHECK ("app"."vaccine_types"."series_doses" = 1 or "app"."vaccine_types"."series_interval_days" between 1 and 365),
	CONSTRAINT "vaccine_types_booster_days_check" CHECK ("app"."vaccine_types"."booster_days" is null or "app"."vaccine_types"."booster_days" between 1 and 1825)
);
--> statement-breakpoint
ALTER TABLE "app"."message_templates" DROP CONSTRAINT "message_templates_purpose_check";--> statement-breakpoint
ALTER TABLE "app"."messages" DROP CONSTRAINT "messages_purpose_check";--> statement-breakpoint
ALTER TABLE "app"."vaccinations" ADD CONSTRAINT "vaccinations_plan_item_id_treatment_plan_items_id_fk" FOREIGN KEY ("plan_item_id") REFERENCES "app"."treatment_plan_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."vaccinations" ADD CONSTRAINT "vaccinations_superseded_by_vaccinations_id_fk" FOREIGN KEY ("superseded_by") REFERENCES "app"."vaccinations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."vaccinations" ADD CONSTRAINT "vaccinations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."vaccinations" ADD CONSTRAINT "vaccinations_patient_fk" FOREIGN KEY ("clinic_id","patient_id") REFERENCES "app"."patients"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."vaccinations" ADD CONSTRAINT "vaccinations_type_fk" FOREIGN KEY ("clinic_id","vaccine_type_id") REFERENCES "app"."vaccine_types"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."vaccinations" ADD CONSTRAINT "vaccinations_doctor_fk" FOREIGN KEY ("clinic_id","doctor_id") REFERENCES "app"."memberships"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."vaccine_types" ADD CONSTRAINT "vaccine_types_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "app"."clinics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."vaccine_types" ADD CONSTRAINT "vaccine_types_catalog_fk" FOREIGN KEY ("clinic_id","catalog_id") REFERENCES "app"."treatment_catalog"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vaccinations_patient_id_idx" ON "app"."vaccinations" USING btree ("patient_id","given_on");--> statement-breakpoint
CREATE INDEX "vaccinations_clinic_id_next_due_on_idx" ON "app"."vaccinations" USING btree ("clinic_id","next_due_on") WHERE next_due_on is not null and superseded_by is null;--> statement-breakpoint
CREATE INDEX "vaccinations_superseded_by_idx" ON "app"."vaccinations" USING btree ("superseded_by") WHERE superseded_by is not null;--> statement-breakpoint
CREATE INDEX "vaccinations_type_idx" ON "app"."vaccinations" USING btree ("vaccine_type_id");--> statement-breakpoint
ALTER TABLE "app"."message_templates" ADD CONSTRAINT "message_templates_purpose_check" CHECK ("app"."message_templates"."purpose" in ('appointment_reminder', 'payment_reminder', 'installment_reminder', 'no_show', 'recall', 'birthday', 'vaccine_due', 'general'));--> statement-breakpoint
ALTER TABLE "app"."messages" ADD CONSTRAINT "messages_purpose_check" CHECK ("app"."messages"."purpose" in ('appointment_reminder', 'payment_reminder', 'installment_reminder', 'no_show', 'recall', 'birthday', 'vaccine_due', 'general'));--> statement-breakpoint
-- Hand-written (K-046). Vaccine types are clinic configuration (tenant
-- policy); vaccinations are health records (PHI policy + the doctor "own
-- patients" scope of K-037).
ALTER TABLE app.vaccine_types ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.vaccine_types FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY vaccine_types_tenant ON app.vaccine_types FOR ALL
  USING (clinic_id = app.current_clinic_id())
  WITH CHECK (clinic_id = app.current_clinic_id());--> statement-breakpoint
CREATE TRIGGER vaccine_types_set_updated_at BEFORE UPDATE ON app.vaccine_types
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();--> statement-breakpoint
ALTER TABLE app.vaccinations ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.vaccinations FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY vaccinations_select ON app.vaccinations FOR SELECT
  USING (app.phi_access(clinic_id, false));--> statement-breakpoint
CREATE POLICY vaccinations_insert ON app.vaccinations FOR INSERT
  WITH CHECK (app.phi_access(clinic_id, true));--> statement-breakpoint
CREATE POLICY vaccinations_update ON app.vaccinations FOR UPDATE
  USING (app.phi_access(clinic_id, true))
  WITH CHECK (app.phi_access(clinic_id, true));--> statement-breakpoint
CREATE POLICY vaccinations_delete ON app.vaccinations FOR DELETE
  USING (app.phi_access(clinic_id, true));--> statement-breakpoint
CREATE POLICY vaccinations_own_scope ON app.vaccinations AS RESTRICTIVE FOR ALL
  USING (app.patient_in_scope(patient_id))
  WITH CHECK (app.patient_in_scope(patient_id));--> statement-breakpoint
CREATE TRIGGER vaccinations_set_updated_at BEFORE UPDATE ON app.vaccinations
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();--> statement-breakpoint
-- The vaccinating doctor joins the care team, like an appointment's doctor.
CREATE TRIGGER vaccinations_care_team BEFORE INSERT OR UPDATE OF doctor_id ON app.vaccinations
  FOR EACH ROW EXECUTE FUNCTION app.care_team_from_doctor();
