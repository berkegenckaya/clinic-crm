CREATE TABLE "app"."appointments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"doctor_id" uuid,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"title" text,
	"notes" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appointments_time_check" CHECK ("app"."appointments"."ends_at" > "app"."appointments"."starts_at"),
	CONSTRAINT "appointments_status_check" CHECK ("app"."appointments"."status" in ('scheduled', 'completed', 'cancelled', 'no_show'))
);
--> statement-breakpoint
ALTER TABLE "app"."units" ADD CONSTRAINT "units_clinic_id_branch_id_id_key" UNIQUE("clinic_id","branch_id","id");--> statement-breakpoint
ALTER TABLE "app"."appointments" ADD CONSTRAINT "appointments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."appointments" ADD CONSTRAINT "appointments_branch_fk" FOREIGN KEY ("clinic_id","branch_id") REFERENCES "app"."branches"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."appointments" ADD CONSTRAINT "appointments_unit_fk" FOREIGN KEY ("clinic_id","branch_id","unit_id") REFERENCES "app"."units"("clinic_id","branch_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."appointments" ADD CONSTRAINT "appointments_patient_fk" FOREIGN KEY ("clinic_id","patient_id") REFERENCES "app"."patients"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."appointments" ADD CONSTRAINT "appointments_doctor_fk" FOREIGN KEY ("clinic_id","doctor_id") REFERENCES "app"."memberships"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appointments_clinic_id_starts_at_idx" ON "app"."appointments" USING btree ("clinic_id","starts_at");--> statement-breakpoint
CREATE INDEX "appointments_unit_id_starts_at_idx" ON "app"."appointments" USING btree ("unit_id","starts_at");--> statement-breakpoint
CREATE INDEX "appointments_doctor_id_starts_at_idx" ON "app"."appointments" USING btree ("doctor_id","starts_at");--> statement-breakpoint
CREATE INDEX "appointments_patient_id_starts_at_idx" ON "app"."appointments" USING btree ("patient_id","starts_at");--> statement-breakpoint
--> statement-breakpoint

-- Hand-written: appointments reveal who is a patient of the clinic, so they
-- follow the same PHI policy as patients (K-006, K-007).
ALTER TABLE app.appointments ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.appointments FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY appointments_select ON app.appointments FOR SELECT
  USING (app.phi_access(clinic_id, false));--> statement-breakpoint
CREATE POLICY appointments_insert ON app.appointments FOR INSERT
  WITH CHECK (app.phi_access(clinic_id, true));--> statement-breakpoint
CREATE POLICY appointments_update ON app.appointments FOR UPDATE
  USING (app.phi_access(clinic_id, true))
  WITH CHECK (app.phi_access(clinic_id, true));--> statement-breakpoint
CREATE POLICY appointments_delete ON app.appointments FOR DELETE
  USING (app.phi_access(clinic_id, true));--> statement-breakpoint
CREATE TRIGGER appointments_set_updated_at BEFORE UPDATE ON app.appointments
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
