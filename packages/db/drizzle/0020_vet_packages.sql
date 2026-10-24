CREATE TABLE "app"."package_template_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"template_id" uuid NOT NULL,
	"vaccine_type_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"offset_days" integer DEFAULT 0 NOT NULL,
	"share" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "package_template_items_template_id_position_key" UNIQUE("template_id","position"),
	CONSTRAINT "package_template_items_offset_check" CHECK ("app"."package_template_items"."offset_days" between 0 and 730),
	CONSTRAINT "package_template_items_share_check" CHECK ("app"."package_template_items"."share" >= 0)
);
--> statement-breakpoint
CREATE TABLE "app"."package_templates" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"name" text NOT NULL,
	"species" text[] DEFAULT '{}'::text[] NOT NULL,
	"catalog_id" uuid NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "package_templates_clinic_id_id_key" UNIQUE("clinic_id","id")
);
--> statement-breakpoint
CREATE TABLE "app"."patient_package_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"package_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"vaccine_type_id" uuid,
	"name" text NOT NULL,
	"position" smallint NOT NULL,
	"due_on" date NOT NULL,
	"share" bigint DEFAULT 0 NOT NULL,
	"vaccination_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_package_items_package_id_position_key" UNIQUE("package_id","position"),
	CONSTRAINT "patient_package_items_share_check" CHECK ("app"."patient_package_items"."share" >= 0)
);
--> statement-breakpoint
CREATE TABLE "app"."patient_packages" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"template_id" uuid,
	"name" text NOT NULL,
	"price" bigint NOT NULL,
	"started_on" date NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"plan_item_id" uuid,
	"cancelled_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_packages_clinic_id_id_key" UNIQUE("clinic_id","id"),
	CONSTRAINT "patient_packages_status_check" CHECK ("app"."patient_packages"."status" in ('active', 'completed', 'cancelled')),
	CONSTRAINT "patient_packages_price_check" CHECK ("app"."patient_packages"."price" >= 0)
);
--> statement-breakpoint
ALTER TABLE "app"."inventory_items" DROP CONSTRAINT "inventory_items_category_check";--> statement-breakpoint
ALTER TABLE "app"."inventory_items" ADD COLUMN "vaccine_type_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."inventory_movements" ADD COLUMN "lot_no" text;--> statement-breakpoint
ALTER TABLE "app"."inventory_movements" ADD COLUMN "expires_on" date;--> statement-breakpoint
ALTER TABLE "app"."inventory_movements" ADD COLUMN "vaccination_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."vaccinations" ADD COLUMN "expires_on" date;--> statement-breakpoint
ALTER TABLE "app"."vaccinations" ADD COLUMN "inventory_item_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."vaccine_types" ADD COLUMN "kind" text DEFAULT 'vaccine' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."package_template_items" ADD CONSTRAINT "package_template_items_template_fk" FOREIGN KEY ("clinic_id","template_id") REFERENCES "app"."package_templates"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."package_template_items" ADD CONSTRAINT "package_template_items_type_fk" FOREIGN KEY ("clinic_id","vaccine_type_id") REFERENCES "app"."vaccine_types"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."package_templates" ADD CONSTRAINT "package_templates_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "app"."clinics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."package_templates" ADD CONSTRAINT "package_templates_catalog_fk" FOREIGN KEY ("clinic_id","catalog_id") REFERENCES "app"."treatment_catalog"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."patient_package_items" ADD CONSTRAINT "patient_package_items_vaccination_id_vaccinations_id_fk" FOREIGN KEY ("vaccination_id") REFERENCES "app"."vaccinations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."patient_package_items" ADD CONSTRAINT "patient_package_items_package_fk" FOREIGN KEY ("clinic_id","package_id") REFERENCES "app"."patient_packages"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."patient_package_items" ADD CONSTRAINT "patient_package_items_patient_fk" FOREIGN KEY ("clinic_id","patient_id") REFERENCES "app"."patients"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."patient_package_items" ADD CONSTRAINT "patient_package_items_type_fk" FOREIGN KEY ("clinic_id","vaccine_type_id") REFERENCES "app"."vaccine_types"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."patient_packages" ADD CONSTRAINT "patient_packages_template_id_package_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "app"."package_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."patient_packages" ADD CONSTRAINT "patient_packages_plan_item_id_treatment_plan_items_id_fk" FOREIGN KEY ("plan_item_id") REFERENCES "app"."treatment_plan_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."patient_packages" ADD CONSTRAINT "patient_packages_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."patient_packages" ADD CONSTRAINT "patient_packages_patient_fk" FOREIGN KEY ("clinic_id","patient_id") REFERENCES "app"."patients"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "package_template_items_type_idx" ON "app"."package_template_items" USING btree ("vaccine_type_id");--> statement-breakpoint
CREATE UNIQUE INDEX "patient_package_items_vaccination_id_key" ON "app"."patient_package_items" USING btree ("vaccination_id") WHERE vaccination_id is not null;--> statement-breakpoint
CREATE INDEX "patient_package_items_open_idx" ON "app"."patient_package_items" USING btree ("patient_id","vaccine_type_id") WHERE vaccination_id is null;--> statement-breakpoint
CREATE INDEX "patient_packages_patient_id_idx" ON "app"."patient_packages" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "patient_packages_template_id_idx" ON "app"."patient_packages" USING btree ("template_id");--> statement-breakpoint
ALTER TABLE "app"."vaccinations" ADD CONSTRAINT "vaccinations_inventory_item_fk" FOREIGN KEY ("clinic_id","inventory_item_id") REFERENCES "app"."inventory_items"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_movements_vaccination_id_idx" ON "app"."inventory_movements" USING btree ("vaccination_id") WHERE vaccination_id is not null;--> statement-breakpoint
ALTER TABLE "app"."inventory_items" ADD CONSTRAINT "inventory_items_category_check" CHECK ("app"."inventory_items"."category" in ('consumable', 'restorative', 'endodontic', 'implant', 'prosthetic', 'medicine', 'hygiene', 'equipment', 'vaccine', 'other'));--> statement-breakpoint
ALTER TABLE "app"."vaccine_types" ADD CONSTRAINT "vaccine_types_kind_check" CHECK ("app"."vaccine_types"."kind" in ('vaccine', 'antiparasitic', 'medication', 'procedure'));--> statement-breakpoint
-- Hand-written (K-050). Foreign keys across inventory.ts / veterinary.ts,
-- which cannot import each other.
ALTER TABLE app.inventory_items ADD CONSTRAINT inventory_items_vaccine_type_fk
  FOREIGN KEY (clinic_id, vaccine_type_id) REFERENCES app.vaccine_types (clinic_id, id);--> statement-breakpoint
CREATE INDEX inventory_items_vaccine_type_idx ON app.inventory_items (vaccine_type_id)
  WHERE vaccine_type_id is not null;--> statement-breakpoint
ALTER TABLE app.inventory_movements ADD CONSTRAINT inventory_movements_vaccination_fk
  FOREIGN KEY (vaccination_id) REFERENCES app.vaccinations (id) ON DELETE cascade;--> statement-breakpoint
-- The antiparasitic defaults (K-046) become their own kind. The owner
-- bypasses RLS only while it is not forced (as in 0015).
ALTER TABLE app.vaccine_types NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
UPDATE app.vaccine_types SET kind = 'antiparasitic' WHERE name in ('İç parazit', 'Dış parazit');--> statement-breakpoint
ALTER TABLE app.vaccine_types FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Package templates are clinic configuration (tenant policy); sold packages
-- are health records (PHI policy + the doctor scope of K-037).
ALTER TABLE app.package_templates ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.package_templates FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY package_templates_tenant ON app.package_templates FOR ALL
  USING (clinic_id = app.current_clinic_id())
  WITH CHECK (clinic_id = app.current_clinic_id());--> statement-breakpoint
CREATE TRIGGER package_templates_set_updated_at BEFORE UPDATE ON app.package_templates
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();--> statement-breakpoint
ALTER TABLE app.package_template_items ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.package_template_items FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY package_template_items_tenant ON app.package_template_items FOR ALL
  USING (clinic_id = app.current_clinic_id())
  WITH CHECK (clinic_id = app.current_clinic_id());--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['patient_packages', 'patient_package_items'] LOOP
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
  END LOOP;
END $$;--> statement-breakpoint
CREATE TRIGGER patient_packages_set_updated_at BEFORE UPDATE ON app.patient_packages
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
