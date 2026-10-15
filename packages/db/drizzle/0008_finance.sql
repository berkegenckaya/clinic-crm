CREATE TABLE "app"."expenses" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"branch_id" uuid,
	"category" text NOT NULL,
	"description" text,
	"amount" bigint NOT NULL,
	"currency" text DEFAULT 'TRY' NOT NULL,
	"method" text NOT NULL,
	"spent_on" date NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expenses_category_check" CHECK ("app"."expenses"."category" in ('rent', 'salary', 'lab', 'supplies', 'utilities', 'tax', 'marketing', 'other')),
	CONSTRAINT "expenses_method_check" CHECK ("app"."expenses"."method" in ('cash', 'card', 'transfer', 'other')),
	CONSTRAINT "expenses_amount_check" CHECK ("app"."expenses"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."installment_plans" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"total" bigint NOT NULL,
	"currency" text DEFAULT 'TRY' NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"notes" text,
	"cancelled_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "installment_plans_clinic_id_id_key" UNIQUE("clinic_id","id"),
	CONSTRAINT "installment_plans_total_check" CHECK ("app"."installment_plans"."total" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."installments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"due_date" date NOT NULL,
	"amount" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "installments_plan_id_seq_key" UNIQUE("plan_id","seq"),
	CONSTRAINT "installments_amount_check" CHECK ("app"."installments"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."payments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"branch_id" uuid,
	"plan_id" uuid,
	"kind" text DEFAULT 'payment' NOT NULL,
	"method" text NOT NULL,
	"amount" bigint NOT NULL,
	"currency" text DEFAULT 'TRY' NOT NULL,
	"paid_at" timestamp with time zone DEFAULT now() NOT NULL,
	"receipt_no" bigint NOT NULL,
	"notes" text,
	"collected_by" uuid,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" uuid,
	"cancel_reason" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_clinic_id_receipt_no_key" UNIQUE("clinic_id","receipt_no"),
	CONSTRAINT "payments_kind_check" CHECK ("app"."payments"."kind" in ('payment', 'refund')),
	CONSTRAINT "payments_method_check" CHECK ("app"."payments"."method" in ('cash', 'card', 'transfer', 'other')),
	CONSTRAINT "payments_amount_check" CHECK ("app"."payments"."amount" > 0),
	CONSTRAINT "payments_cancel_check" CHECK (("app"."payments"."cancelled_at" is null) = ("app"."payments"."cancel_reason" is null))
);
--> statement-breakpoint
ALTER TABLE "app"."treatment_plan_items" ADD COLUMN "discount" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."expenses" ADD CONSTRAINT "expenses_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "app"."clinics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."expenses" ADD CONSTRAINT "expenses_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."expenses" ADD CONSTRAINT "expenses_branch_fk" FOREIGN KEY ("clinic_id","branch_id") REFERENCES "app"."branches"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."installment_plans" ADD CONSTRAINT "installment_plans_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."installment_plans" ADD CONSTRAINT "installment_plans_patient_fk" FOREIGN KEY ("clinic_id","patient_id") REFERENCES "app"."patients"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."installments" ADD CONSTRAINT "installments_plan_fk" FOREIGN KEY ("clinic_id","plan_id") REFERENCES "app"."installment_plans"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_patient_fk" FOREIGN KEY ("clinic_id","patient_id") REFERENCES "app"."patients"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_branch_fk" FOREIGN KEY ("clinic_id","branch_id") REFERENCES "app"."branches"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_plan_fk" FOREIGN KEY ("clinic_id","plan_id") REFERENCES "app"."treatment_plans"("clinic_id","id") ON DELETE SET NULL ("plan_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_collected_by_fk" FOREIGN KEY ("clinic_id","collected_by") REFERENCES "app"."memberships"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_cancelled_by_fk" FOREIGN KEY ("clinic_id","cancelled_by") REFERENCES "app"."memberships"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "expenses_clinic_id_spent_on_idx" ON "app"."expenses" USING btree ("clinic_id","spent_on");--> statement-breakpoint
CREATE INDEX "installment_plans_patient_id_idx" ON "app"."installment_plans" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "payments_patient_id_idx" ON "app"."payments" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "payments_clinic_id_paid_at_idx" ON "app"."payments" USING btree ("clinic_id","paid_at");--> statement-breakpoint
ALTER TABLE "app"."treatment_plan_items" ADD CONSTRAINT "treatment_plan_items_discount_check" CHECK ("app"."treatment_plan_items"."discount" >= 0 and "app"."treatment_plan_items"."discount" <= "app"."treatment_plan_items"."price");
-- Hand-written: payments and installment schedules belong to a patient and
-- follow the PHI policy; expenses are clinic data (tenant policy). K-024.
ALTER TABLE app.expenses ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.expenses FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY expenses_tenant ON app.expenses FOR ALL
  USING (clinic_id = app.current_clinic_id())
  WITH CHECK (clinic_id = app.current_clinic_id());--> statement-breakpoint

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['payments','installment_plans','installments'] LOOP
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
  FOREACH t IN ARRAY ARRAY['payments','installment_plans','installments','expenses'] LOOP
    EXECUTE format('CREATE TRIGGER %I_set_updated_at BEFORE UPDATE ON app.%I
                    FOR EACH ROW EXECUTE FUNCTION app.set_updated_at()', t, t);
  END LOOP;
END $$;
--> statement-breakpoint

-- Payments are never deleted, only cancelled (K-024). The receipt number and
-- money fields are fixed once written.
CREATE FUNCTION app.payments_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- Cascades from purging a patient or clinic (depth > 1) are allowed.
    IF pg_trigger_depth() > 1 THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'payments are cancelled, not deleted' USING ERRCODE = '42501';
  END IF;
  IF NEW.amount <> OLD.amount OR NEW.kind <> OLD.kind OR NEW.receipt_no <> OLD.receipt_no
     OR NEW.patient_id <> OLD.patient_id OR (OLD.cancelled_at IS NOT NULL AND NEW.cancelled_at IS NULL) THEN
    RAISE EXCEPTION 'payment is immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER payments_guard BEFORE UPDATE OR DELETE ON app.payments
  FOR EACH ROW EXECUTE FUNCTION app.payments_guard();
