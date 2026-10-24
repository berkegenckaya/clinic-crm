CREATE TABLE "app"."lab_panels" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"name" text NOT NULL,
	"species" text[] DEFAULT '{}'::text[] NOT NULL,
	"catalog_id" uuid,
	"params" jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lab_panels_clinic_id_id_key" UNIQUE("clinic_id","id"),
	CONSTRAINT "lab_panels_params_check" CHECK (jsonb_array_length("app"."lab_panels"."params") between 1 and 100)
);
--> statement-breakpoint
CREATE TABLE "app"."lab_results" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"visit_id" uuid,
	"panel_id" uuid,
	"panel_name" text NOT NULL,
	"taken_on" date NOT NULL,
	"doctor_id" uuid,
	"lab" text,
	"values" jsonb NOT NULL,
	"file_id" uuid,
	"notes" text,
	"plan_item_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lab_results_values_check" CHECK (jsonb_array_length("app"."lab_results"."values") between 1 and 100)
);
--> statement-breakpoint
ALTER TABLE "app"."lab_panels" ADD CONSTRAINT "lab_panels_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "app"."clinics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."lab_panels" ADD CONSTRAINT "lab_panels_catalog_fk" FOREIGN KEY ("clinic_id","catalog_id") REFERENCES "app"."treatment_catalog"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."lab_results" ADD CONSTRAINT "lab_results_visit_id_clinical_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "app"."clinical_visits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."lab_results" ADD CONSTRAINT "lab_results_panel_id_lab_panels_id_fk" FOREIGN KEY ("panel_id") REFERENCES "app"."lab_panels"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."lab_results" ADD CONSTRAINT "lab_results_file_id_patient_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "app"."patient_files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."lab_results" ADD CONSTRAINT "lab_results_plan_item_id_treatment_plan_items_id_fk" FOREIGN KEY ("plan_item_id") REFERENCES "app"."treatment_plan_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."lab_results" ADD CONSTRAINT "lab_results_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."lab_results" ADD CONSTRAINT "lab_results_patient_fk" FOREIGN KEY ("clinic_id","patient_id") REFERENCES "app"."patients"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."lab_results" ADD CONSTRAINT "lab_results_doctor_fk" FOREIGN KEY ("clinic_id","doctor_id") REFERENCES "app"."memberships"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lab_results_patient_id_idx" ON "app"."lab_results" USING btree ("patient_id","taken_on");--> statement-breakpoint
CREATE INDEX "lab_results_visit_id_idx" ON "app"."lab_results" USING btree ("visit_id") WHERE visit_id is not null;--> statement-breakpoint
-- Lab panels are clinic configuration (tenant policy); lab results are health
-- records (PHI policy + the doctor "own patients" scope of K-037).
ALTER TABLE app.lab_panels ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.lab_panels FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY lab_panels_tenant ON app.lab_panels FOR ALL
  USING (clinic_id = app.current_clinic_id())
  WITH CHECK (clinic_id = app.current_clinic_id());--> statement-breakpoint
CREATE TRIGGER lab_panels_set_updated_at BEFORE UPDATE ON app.lab_panels
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();--> statement-breakpoint
ALTER TABLE app.lab_results ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.lab_results FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY lab_results_select ON app.lab_results FOR SELECT
  USING (app.phi_access(clinic_id, false));--> statement-breakpoint
CREATE POLICY lab_results_insert ON app.lab_results FOR INSERT
  WITH CHECK (app.phi_access(clinic_id, true));--> statement-breakpoint
CREATE POLICY lab_results_update ON app.lab_results FOR UPDATE
  USING (app.phi_access(clinic_id, true))
  WITH CHECK (app.phi_access(clinic_id, true));--> statement-breakpoint
CREATE POLICY lab_results_delete ON app.lab_results FOR DELETE
  USING (app.phi_access(clinic_id, true));--> statement-breakpoint
CREATE POLICY lab_results_own_scope ON app.lab_results AS RESTRICTIVE FOR ALL
  USING (app.patient_in_scope(patient_id))
  WITH CHECK (app.patient_in_scope(patient_id));--> statement-breakpoint
CREATE TRIGGER lab_results_set_updated_at BEFORE UPDATE ON app.lab_results
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();--> statement-breakpoint
-- The doctor who records the result joins the care team.
CREATE TRIGGER lab_results_care_team BEFORE INSERT OR UPDATE OF doctor_id ON app.lab_results
  FOR EACH ROW EXECUTE FUNCTION app.care_team_from_doctor();
