CREATE TABLE "app"."tooth_findings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"tooth" smallint NOT NULL,
	"surfaces" text[] DEFAULT '{}'::text[] NOT NULL,
	"kind" text NOT NULL,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tooth_findings_tooth_check" CHECK (("app"."tooth_findings"."tooth" / 10 between 1 and 4 and "app"."tooth_findings"."tooth" % 10 between 1 and 8)
   or ("app"."tooth_findings"."tooth" / 10 between 5 and 8 and "app"."tooth_findings"."tooth" % 10 between 1 and 5)),
	CONSTRAINT "tooth_findings_surfaces_check" CHECK ("app"."tooth_findings"."surfaces" <@ array['M','O','D','B','L']::text[]),
	CONSTRAINT "tooth_findings_kind_check" CHECK ("app"."tooth_findings"."kind" in ('caries', 'filling', 'root_canal', 'crown', 'bridge', 'implant', 'missing', 'fracture', 'impacted'))
);
--> statement-breakpoint
CREATE TABLE "app"."treatment_catalog" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"category" text NOT NULL,
	"name" text NOT NULL,
	"scope" text NOT NULL,
	"price" bigint,
	"currency" text DEFAULT 'TRY' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "treatment_catalog_clinic_id_id_key" UNIQUE("clinic_id","id"),
	CONSTRAINT "treatment_catalog_scope_check" CHECK ("app"."treatment_catalog"."scope" in ('tooth', 'surface', 'jaw', 'mouth')),
	CONSTRAINT "treatment_catalog_price_check" CHECK ("app"."treatment_catalog"."price" is null or "app"."treatment_catalog"."price" >= 0)
);
--> statement-breakpoint
CREATE TABLE "app"."treatment_plan_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"catalog_id" uuid,
	"name" text NOT NULL,
	"tooth" smallint,
	"surfaces" text[] DEFAULT '{}'::text[] NOT NULL,
	"jaw" text,
	"price" bigint DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'TRY' NOT NULL,
	"status" text DEFAULT 'planned' NOT NULL,
	"done_at" timestamp with time zone,
	"done_by" uuid,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "treatment_plan_items_tooth_check" CHECK ("app"."treatment_plan_items"."tooth" is null or (("app"."treatment_plan_items"."tooth" / 10 between 1 and 4 and "app"."treatment_plan_items"."tooth" % 10 between 1 and 8)
   or ("app"."treatment_plan_items"."tooth" / 10 between 5 and 8 and "app"."treatment_plan_items"."tooth" % 10 between 1 and 5))),
	CONSTRAINT "treatment_plan_items_surfaces_check" CHECK ("app"."treatment_plan_items"."surfaces" <@ array['M','O','D','B','L']::text[]),
	CONSTRAINT "treatment_plan_items_jaw_check" CHECK ("app"."treatment_plan_items"."jaw" is null or "app"."treatment_plan_items"."jaw" in ('upper', 'lower')),
	CONSTRAINT "treatment_plan_items_price_check" CHECK ("app"."treatment_plan_items"."price" >= 0),
	CONSTRAINT "treatment_plan_items_status_check" CHECK ("app"."treatment_plan_items"."status" in ('planned', 'done', 'cancelled')),
	CONSTRAINT "treatment_plan_items_done_check" CHECK (("app"."treatment_plan_items"."status" = 'done') = ("app"."treatment_plan_items"."done_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "app"."treatment_plans" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"doctor_id" uuid,
	"notes" text,
	"approved_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "treatment_plans_clinic_id_id_key" UNIQUE("clinic_id","id"),
	CONSTRAINT "treatment_plans_status_check" CHECK ("app"."treatment_plans"."status" in ('draft', 'approved', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "app"."tooth_findings" ADD CONSTRAINT "tooth_findings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tooth_findings" ADD CONSTRAINT "tooth_findings_patient_fk" FOREIGN KEY ("clinic_id","patient_id") REFERENCES "app"."patients"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."treatment_catalog" ADD CONSTRAINT "treatment_catalog_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "app"."clinics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."treatment_plan_items" ADD CONSTRAINT "treatment_plan_items_plan_fk" FOREIGN KEY ("clinic_id","plan_id") REFERENCES "app"."treatment_plans"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."treatment_plan_items" ADD CONSTRAINT "treatment_plan_items_catalog_fk" FOREIGN KEY ("clinic_id","catalog_id") REFERENCES "app"."treatment_catalog"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."treatment_plan_items" ADD CONSTRAINT "treatment_plan_items_done_by_fk" FOREIGN KEY ("clinic_id","done_by") REFERENCES "app"."memberships"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."treatment_plans" ADD CONSTRAINT "treatment_plans_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."treatment_plans" ADD CONSTRAINT "treatment_plans_patient_fk" FOREIGN KEY ("clinic_id","patient_id") REFERENCES "app"."patients"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."treatment_plans" ADD CONSTRAINT "treatment_plans_doctor_fk" FOREIGN KEY ("clinic_id","doctor_id") REFERENCES "app"."memberships"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tooth_findings_patient_id_idx" ON "app"."tooth_findings" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "treatment_catalog_clinic_id_sort_order_idx" ON "app"."treatment_catalog" USING btree ("clinic_id","sort_order");--> statement-breakpoint
CREATE INDEX "treatment_plan_items_plan_id_idx" ON "app"."treatment_plan_items" USING btree ("plan_id");--> statement-breakpoint
CREATE INDEX "treatment_plan_items_catalog_id_idx" ON "app"."treatment_plan_items" USING btree ("catalog_id");--> statement-breakpoint
CREATE INDEX "treatment_plans_patient_id_idx" ON "app"."treatment_plans" USING btree ("patient_id");--> statement-breakpoint

-- Hand-written: the catalogue is clinic configuration (tenant policy); findings
-- and plans are health data and follow the PHI policy (K-006, K-007, K-020).
ALTER TABLE app.treatment_catalog ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.treatment_catalog FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY treatment_catalog_tenant ON app.treatment_catalog FOR ALL
  USING (clinic_id = app.current_clinic_id())
  WITH CHECK (clinic_id = app.current_clinic_id());--> statement-breakpoint

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tooth_findings','treatment_plans','treatment_plan_items'] LOOP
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
  END LOOP;
END $$;
--> statement-breakpoint

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['treatment_catalog','tooth_findings','treatment_plans','treatment_plan_items'] LOOP
    EXECUTE format('CREATE TRIGGER %I_set_updated_at BEFORE UPDATE ON app.%I
                    FOR EACH ROW EXECUTE FUNCTION app.set_updated_at()', t, t);
  END LOOP;
END $$;
