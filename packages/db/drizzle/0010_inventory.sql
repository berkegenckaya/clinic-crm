CREATE TABLE "app"."inventory_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"name" text NOT NULL,
	"category" text DEFAULT 'consumable' NOT NULL,
	"unit" text DEFAULT 'adet' NOT NULL,
	"min_stock" numeric(12, 2) DEFAULT 0 NOT NULL,
	"unit_cost" bigint,
	"supplier" text,
	"code" text,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_items_clinic_id_id_key" UNIQUE("clinic_id","id"),
	CONSTRAINT "inventory_items_category_check" CHECK ("app"."inventory_items"."category" in ('consumable', 'restorative', 'endodontic', 'implant', 'prosthetic', 'medicine', 'hygiene', 'equipment', 'other')),
	CONSTRAINT "inventory_items_min_stock_check" CHECK ("app"."inventory_items"."min_stock" >= 0),
	CONSTRAINT "inventory_items_unit_cost_check" CHECK ("app"."inventory_items"."unit_cost" is null or "app"."inventory_items"."unit_cost" >= 0)
);
--> statement-breakpoint
CREATE TABLE "app"."inventory_movements" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"quantity" numeric(12, 2) NOT NULL,
	"unit_cost" bigint,
	"plan_item_id" uuid,
	"expense_id" uuid,
	"note" text,
	"member_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_movements_kind_check" CHECK ("app"."inventory_movements"."kind" in ('in', 'out', 'count', 'use')),
	CONSTRAINT "inventory_movements_quantity_check" CHECK ("app"."inventory_movements"."quantity" <> 0)
);
--> statement-breakpoint
CREATE TABLE "app"."treatment_materials" (
	"clinic_id" uuid NOT NULL,
	"catalog_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"quantity" numeric(12, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "treatment_materials_pkey" PRIMARY KEY("catalog_id","item_id"),
	CONSTRAINT "treatment_materials_quantity_check" CHECK ("app"."treatment_materials"."quantity" > 0)
);
--> statement-breakpoint
ALTER TABLE "app"."inventory_items" ADD CONSTRAINT "inventory_items_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "app"."clinics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."inventory_movements" ADD CONSTRAINT "inventory_movements_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."inventory_movements" ADD CONSTRAINT "inventory_movements_item_fk" FOREIGN KEY ("clinic_id","item_id") REFERENCES "app"."inventory_items"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."inventory_movements" ADD CONSTRAINT "inventory_movements_branch_fk" FOREIGN KEY ("clinic_id","branch_id") REFERENCES "app"."branches"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."inventory_movements" ADD CONSTRAINT "inventory_movements_member_fk" FOREIGN KEY ("clinic_id","member_id") REFERENCES "app"."memberships"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."inventory_movements" ADD CONSTRAINT "inventory_movements_expense_fk" FOREIGN KEY ("expense_id") REFERENCES "app"."expenses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."treatment_materials" ADD CONSTRAINT "treatment_materials_catalog_fk" FOREIGN KEY ("clinic_id","catalog_id") REFERENCES "app"."treatment_catalog"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."treatment_materials" ADD CONSTRAINT "treatment_materials_item_fk" FOREIGN KEY ("clinic_id","item_id") REFERENCES "app"."inventory_items"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_items_clinic_id_name_idx" ON "app"."inventory_items" USING btree ("clinic_id","name");--> statement-breakpoint
CREATE INDEX "inventory_movements_item_id_idx" ON "app"."inventory_movements" USING btree ("item_id","created_at");--> statement-breakpoint
CREATE INDEX "inventory_movements_clinic_id_created_at_idx" ON "app"."inventory_movements" USING btree ("clinic_id","created_at");--> statement-breakpoint
CREATE INDEX "inventory_movements_plan_item_id_idx" ON "app"."inventory_movements" USING btree ("plan_item_id") WHERE plan_item_id is not null;--> statement-breakpoint
-- Hand-written: materials, stock ledger and treatment material links are
-- clinic data, not patient data (tenant policy). K-031.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['inventory_items','inventory_movements','treatment_materials'] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I_tenant ON app.%I FOR ALL
                    USING (clinic_id = app.current_clinic_id())
                    WITH CHECK (clinic_id = app.current_clinic_id())', t, t);
  END LOOP;
END $$;
--> statement-breakpoint
CREATE TRIGGER inventory_items_set_updated_at BEFORE UPDATE ON app.inventory_items
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
