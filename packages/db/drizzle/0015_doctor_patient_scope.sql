CREATE TABLE "app"."patient_care_team" (
	"clinic_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_care_team_clinic_id_membership_id_patient_id_pk" PRIMARY KEY("clinic_id","membership_id","patient_id")
);
--> statement-breakpoint
ALTER TABLE "app"."patient_care_team" ADD CONSTRAINT "patient_care_team_patient_fk" FOREIGN KEY ("clinic_id","patient_id") REFERENCES "app"."patients"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."patient_care_team" ADD CONSTRAINT "patient_care_team_membership_fk" FOREIGN KEY ("clinic_id","membership_id") REFERENCES "app"."memberships"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Hand-written (K-037): "doctors see only their own patients".
--
-- The API sets app.own_scope to the doctor's membership id when the clinic
-- setting is "own"; empty means no restriction. Own patients are the ones in
-- patient_care_team, which triggers fill from the patient's creator and from
-- appointment / treatment plan doctors. The table has RLS enabled but not
-- forced: only the owner (SECURITY DEFINER functions below) reads or writes it.
ALTER TABLE app.patient_care_team ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY patient_care_team_tenant ON app.patient_care_team FOR SELECT
  USING (clinic_id = app.current_clinic_id());--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON app.patient_care_team FROM clinic_app;--> statement-breakpoint
CREATE INDEX patient_care_team_patient_id_idx ON app.patient_care_team (patient_id);--> statement-breakpoint

CREATE FUNCTION app.patient_in_scope(p_patient uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
RETURN nullif(current_setting('app.own_scope', true), '') IS NULL
  OR EXISTS (
    SELECT 1 FROM app.patient_care_team t
    WHERE t.clinic_id = app.current_clinic_id()
      AND t.membership_id = nullif(current_setting('app.own_scope', true), '')::uuid
      AND t.patient_id = p_patient);--> statement-breakpoint

-- Appointment / plan doctor joins the care team. BEFORE so the row passes the
-- scope check of its own insert (a doctor booking a patient for themselves).
CREATE FUNCTION app.care_team_from_doctor() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF NEW.doctor_id IS NOT NULL THEN
    INSERT INTO app.patient_care_team (clinic_id, patient_id, membership_id)
    VALUES (NEW.clinic_id, NEW.patient_id, NEW.doctor_id)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER appointments_care_team BEFORE INSERT OR UPDATE OF doctor_id ON app.appointments
  FOR EACH ROW EXECUTE FUNCTION app.care_team_from_doctor();--> statement-breakpoint
CREATE TRIGGER treatment_plans_care_team BEFORE INSERT OR UPDATE OF doctor_id ON app.treatment_plans
  FOR EACH ROW EXECUTE FUNCTION app.care_team_from_doctor();--> statement-breakpoint

-- The user who registered the patient (AFTER: the link needs the patient row).
CREATE FUNCTION app.care_team_from_creator() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF NEW.created_by IS NOT NULL THEN
    INSERT INTO app.patient_care_team (clinic_id, patient_id, membership_id)
    SELECT NEW.clinic_id, NEW.id, m.id FROM app.memberships m
    WHERE m.clinic_id = NEW.clinic_id AND m.user_id = NEW.created_by
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER patients_care_team AFTER INSERT ON app.patients
  FOR EACH ROW EXECUTE FUNCTION app.care_team_from_creator();--> statement-breakpoint

-- Restrictive policies are ANDed with the existing PHI policies. The creator
-- check on patients covers INSERT … RETURNING before the AFTER trigger runs.
CREATE POLICY patients_own_scope ON app.patients AS RESTRICTIVE FOR SELECT
  USING (app.patient_in_scope(id) OR created_by = app.current_actor_id());--> statement-breakpoint
CREATE POLICY patients_own_scope_update ON app.patients AS RESTRICTIVE FOR UPDATE
  USING (app.patient_in_scope(id) OR created_by = app.current_actor_id());--> statement-breakpoint
CREATE POLICY patients_own_scope_delete ON app.patients AS RESTRICTIVE FOR DELETE
  USING (app.patient_in_scope(id) OR created_by = app.current_actor_id());--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['appointments', 'tooth_findings', 'treatment_plans', 'payments',
    'installment_plans', 'patient_anamnesis', 'patient_files', 'messages'] LOOP
    EXECUTE format('CREATE POLICY %I_own_scope ON app.%I AS RESTRICTIVE FOR ALL
                    USING (app.patient_in_scope(patient_id))
                    WITH CHECK (app.patient_in_scope(patient_id))', t, t);
  END LOOP;
END $$;--> statement-breakpoint

-- Backfill. The owner bypasses RLS only while it is not forced.
ALTER TABLE app.appointments NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.treatment_plans NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.patients NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.memberships NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
INSERT INTO app.patient_care_team (clinic_id, patient_id, membership_id)
SELECT clinic_id, patient_id, doctor_id FROM app.appointments WHERE doctor_id IS NOT NULL
UNION
SELECT clinic_id, patient_id, doctor_id FROM app.treatment_plans WHERE doctor_id IS NOT NULL
UNION
SELECT p.clinic_id, p.id, m.id FROM app.patients p
  JOIN app.memberships m ON m.clinic_id = p.clinic_id AND m.user_id = p.created_by
ON CONFLICT DO NOTHING;--> statement-breakpoint
ALTER TABLE app.appointments FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.treatment_plans FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.patients FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.memberships FORCE ROW LEVEL SECURITY;
