CREATE TABLE "app"."clients" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"file_no" bigint NOT NULL,
	"kind" text DEFAULT 'person' NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text,
	"phone_e164" text,
	"email" text,
	"national_id_enc" "bytea",
	"national_id_hash" text,
	"address" text,
	"notes" text,
	"kvkk_consent_at" timestamp with time zone,
	"marketing_consent_at" timestamp with time zone,
	"search_text" text GENERATED ALWAYS AS (app.normalize_search(first_name || ' ' || coalesce(last_name, '') || ' ' || coalesce(phone_e164, ''))) STORED,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "clients_clinic_id_id_key" UNIQUE("clinic_id","id"),
	CONSTRAINT "clients_kind_check" CHECK ("app"."clients"."kind" in ('person', 'organization')),
	CONSTRAINT "clients_person_last_name_check" CHECK ("app"."clients"."kind" = 'organization' or "app"."clients"."last_name" is not null)
);
--> statement-breakpoint
CREATE TABLE "app"."animal_profiles" (
	"patient_id" uuid PRIMARY KEY NOT NULL,
	"clinic_id" uuid NOT NULL,
	"species" text NOT NULL,
	"breed" text,
	"color" text,
	"neutered" boolean DEFAULT false NOT NULL,
	"microchip_no" text,
	"alerts" text[] DEFAULT '{}'::text[] NOT NULL,
	"deceased_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "animal_profiles_species_check" CHECK ("app"."animal_profiles"."species" in ('cat', 'dog', 'bird', 'rabbit', 'rodent', 'reptile', 'other'))
);
--> statement-breakpoint
ALTER TABLE "app"."patients" ADD COLUMN "client_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."treatment_plans" ADD COLUMN "kind" text DEFAULT 'plan' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."clients" ADD CONSTRAINT "clients_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "app"."clinics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."clients" ADD CONSTRAINT "clients_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."animal_profiles" ADD CONSTRAINT "animal_profiles_patient_fk" FOREIGN KEY ("clinic_id","patient_id") REFERENCES "app"."patients"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "clients_clinic_id_file_no_key" ON "app"."clients" USING btree ("clinic_id","file_no");--> statement-breakpoint
CREATE UNIQUE INDEX "clients_clinic_id_national_id_hash_key" ON "app"."clients" USING btree ("clinic_id","national_id_hash") WHERE national_id_hash is not null and deleted_at is null;--> statement-breakpoint
CREATE INDEX "clients_clinic_id_phone_idx" ON "app"."clients" USING btree ("clinic_id","phone_e164");--> statement-breakpoint
CREATE INDEX "clients_search_text_trgm_idx" ON "app"."clients" USING gin (search_text gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "animal_profiles_clinic_id_microchip_no_key" ON "app"."animal_profiles" USING btree ("clinic_id","microchip_no") WHERE microchip_no is not null;--> statement-breakpoint
ALTER TABLE "app"."patients" ADD CONSTRAINT "patients_client_fk" FOREIGN KEY ("clinic_id","client_id") REFERENCES "app"."clients"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patients_client_id_idx" ON "app"."patients" USING btree ("client_id") WHERE client_id is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "treatment_plans_services_key" ON "app"."treatment_plans" USING btree ("clinic_id","patient_id") WHERE kind = 'services';--> statement-breakpoint
ALTER TABLE "app"."treatment_plans" ADD CONSTRAINT "treatment_plans_kind_check" CHECK ("app"."treatment_plans"."kind" in ('plan', 'services'));--> statement-breakpoint
-- Hand-written (K-045). Owners and animal profiles are personal data of the
-- clinic's customers: same PHI policy as patients (platform only with a
-- support grant), plus the doctor "own patients" scope of K-037.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['clients', 'animal_profiles'] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I_select ON app.%I FOR SELECT
                    USING (app.phi_access(clinic_id, false))', t, t);
    EXECUTE format('CREATE POLICY %I_insert ON app.%I FOR INSERT
                    WITH CHECK (app.phi_access(clinic_id, true))', t, t);
    EXECUTE format('CREATE POLICY %I_update ON app.%I FOR UPDATE
                    USING (app.phi_access(clinic_id, true))
                    WITH CHECK (app.phi_access(clinic_id, true))', t, t);
    EXECUTE format('CREATE POLICY %I_delete ON app.%I FOR DELETE
                    USING (app.phi_access(clinic_id, true))', t, t);
    EXECUTE format('CREATE TRIGGER %I_set_updated_at BEFORE UPDATE ON app.%I
                    FOR EACH ROW EXECUTE FUNCTION app.set_updated_at()', t, t);
  END LOOP;
END $$;--> statement-breakpoint
CREATE POLICY animal_profiles_own_scope ON app.animal_profiles AS RESTRICTIVE FOR ALL
  USING (app.patient_in_scope(patient_id))
  WITH CHECK (app.patient_in_scope(patient_id));--> statement-breakpoint
-- A doctor limited to their own patients sees an owner through one of their
-- animals (the patients policy already hides the others) or when they
-- registered the owner themselves.
CREATE FUNCTION app.client_in_scope(p_client uuid, p_created_by uuid) RETURNS boolean
LANGUAGE sql STABLE
RETURN nullif(current_setting('app.own_scope', true), '') IS NULL
  OR p_created_by = app.current_actor_id()
  OR EXISTS (SELECT 1 FROM app.patients p WHERE p.client_id = p_client);--> statement-breakpoint
CREATE POLICY clients_own_scope ON app.clients AS RESTRICTIVE FOR SELECT
  USING (app.client_in_scope(id, created_by));--> statement-breakpoint
CREATE POLICY clients_own_scope_update ON app.clients AS RESTRICTIVE FOR UPDATE
  USING (app.client_in_scope(id, created_by));--> statement-breakpoint
CREATE POLICY clients_own_scope_delete ON app.clients AS RESTRICTIVE FOR DELETE
  USING (app.client_in_scope(id, created_by));--> statement-breakpoint
CREATE INDEX clients_clinic_id_created_at_idx ON app.clients (clinic_id, created_at);
