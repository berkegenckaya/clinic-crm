CREATE TABLE "app"."clinical_visits" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"visited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"doctor_id" uuid,
	"weight_kg" numeric(6, 2),
	"temperature_c" numeric(3, 1),
	"heart_rate" smallint,
	"respiratory_rate" smallint,
	"body_condition" smallint,
	"complaint" text,
	"findings" text,
	"diagnosis" text,
	"plan" text,
	"plan_item_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clinical_visits_weight_check" CHECK ("app"."clinical_visits"."weight_kg" is null or "app"."clinical_visits"."weight_kg" > 0),
	CONSTRAINT "clinical_visits_temperature_check" CHECK ("app"."clinical_visits"."temperature_c" is null or "app"."clinical_visits"."temperature_c" between 25 and 45),
	CONSTRAINT "clinical_visits_heart_rate_check" CHECK ("app"."clinical_visits"."heart_rate" is null or "app"."clinical_visits"."heart_rate" between 1 and 600),
	CONSTRAINT "clinical_visits_respiratory_rate_check" CHECK ("app"."clinical_visits"."respiratory_rate" is null or "app"."clinical_visits"."respiratory_rate" between 1 and 300),
	CONSTRAINT "clinical_visits_body_condition_check" CHECK ("app"."clinical_visits"."body_condition" is null or "app"."clinical_visits"."body_condition" between 1 and 9)
);
--> statement-breakpoint
CREATE TABLE "app"."prescriptions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"visit_id" uuid,
	"doctor_id" uuid,
	"issued_on" date NOT NULL,
	"items" jsonb NOT NULL,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prescriptions_items_check" CHECK (jsonb_array_length("app"."prescriptions"."items") between 1 and 30)
);
--> statement-breakpoint
ALTER TABLE "app"."vaccinations" ADD COLUMN "visit_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."clinical_visits" ADD CONSTRAINT "clinical_visits_plan_item_id_treatment_plan_items_id_fk" FOREIGN KEY ("plan_item_id") REFERENCES "app"."treatment_plan_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."clinical_visits" ADD CONSTRAINT "clinical_visits_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."clinical_visits" ADD CONSTRAINT "clinical_visits_patient_fk" FOREIGN KEY ("clinic_id","patient_id") REFERENCES "app"."patients"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."clinical_visits" ADD CONSTRAINT "clinical_visits_doctor_fk" FOREIGN KEY ("clinic_id","doctor_id") REFERENCES "app"."memberships"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."prescriptions" ADD CONSTRAINT "prescriptions_visit_id_clinical_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "app"."clinical_visits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."prescriptions" ADD CONSTRAINT "prescriptions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."prescriptions" ADD CONSTRAINT "prescriptions_patient_fk" FOREIGN KEY ("clinic_id","patient_id") REFERENCES "app"."patients"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."prescriptions" ADD CONSTRAINT "prescriptions_doctor_fk" FOREIGN KEY ("clinic_id","doctor_id") REFERENCES "app"."memberships"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clinical_visits_patient_id_idx" ON "app"."clinical_visits" USING btree ("patient_id","visited_at");--> statement-breakpoint
CREATE INDEX "prescriptions_patient_id_idx" ON "app"."prescriptions" USING btree ("patient_id","issued_on");--> statement-breakpoint
CREATE INDEX "prescriptions_visit_id_idx" ON "app"."prescriptions" USING btree ("visit_id") WHERE visit_id is not null;--> statement-breakpoint
ALTER TABLE "app"."vaccinations" ADD CONSTRAINT "vaccinations_visit_id_clinical_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "app"."clinical_visits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vaccinations_visit_id_idx" ON "app"."vaccinations" USING btree ("visit_id") WHERE visit_id is not null;--> statement-breakpoint
-- Examinations and prescriptions are health records (PHI policy + the doctor
-- "own patients" scope of K-037).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['clinical_visits', 'prescriptions'] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON app.%I FOR SELECT
                    USING (app.phi_access(clinic_id, false))', t || '_select', t);
    EXECUTE format('CREATE POLICY %I ON app.%I FOR INSERT
                    WITH CHECK (app.phi_access(clinic_id, true))', t || '_insert', t);
    EXECUTE format('CREATE POLICY %I ON app.%I FOR UPDATE
                    USING (app.phi_access(clinic_id, true))
                    WITH CHECK (app.phi_access(clinic_id, true))', t || '_update', t);
    EXECUTE format('CREATE POLICY %I ON app.%I FOR DELETE
                    USING (app.phi_access(clinic_id, true))', t || '_delete', t);
    EXECUTE format('CREATE POLICY %I ON app.%I AS RESTRICTIVE FOR ALL
                    USING (app.patient_in_scope(patient_id))
                    WITH CHECK (app.patient_in_scope(patient_id))', t || '_own_scope', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON app.%I
                    FOR EACH ROW EXECUTE FUNCTION app.set_updated_at()', t || '_set_updated_at', t);
    -- The examining / prescribing doctor joins the care team.
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE OF doctor_id ON app.%I
                    FOR EACH ROW EXECUTE FUNCTION app.care_team_from_doctor()', t || '_care_team', t);
  END LOOP;
END $$;
