CREATE TABLE "app"."message_templates" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"name" text NOT NULL,
	"channel" text DEFAULT 'whatsapp' NOT NULL,
	"body" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_templates_purpose_check" CHECK ("app"."message_templates"."purpose" in ('appointment_reminder', 'payment_reminder', 'installment_reminder', 'no_show', 'recall', 'birthday', 'general')),
	CONSTRAINT "message_templates_channel_check" CHECK ("app"."message_templates"."channel" in ('whatsapp', 'sms'))
);
--> statement-breakpoint
CREATE TABLE "app"."messages" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"template_id" uuid,
	"purpose" text NOT NULL,
	"channel" text NOT NULL,
	"to_phone" text NOT NULL,
	"body" text NOT NULL,
	"provider" text DEFAULT 'manual' NOT NULL,
	"provider_ref" text,
	"status" text DEFAULT 'prepared' NOT NULL,
	"error" text,
	"related_id" uuid,
	"sent_at" timestamp with time zone,
	"member_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_purpose_check" CHECK ("app"."messages"."purpose" in ('appointment_reminder', 'payment_reminder', 'installment_reminder', 'no_show', 'recall', 'birthday', 'general')),
	CONSTRAINT "messages_channel_check" CHECK ("app"."messages"."channel" in ('whatsapp', 'sms')),
	CONSTRAINT "messages_status_check" CHECK ("app"."messages"."status" in ('prepared', 'queued', 'sent', 'failed', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "app"."message_templates" ADD CONSTRAINT "message_templates_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "app"."clinics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."messages" ADD CONSTRAINT "messages_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."messages" ADD CONSTRAINT "messages_patient_fk" FOREIGN KEY ("clinic_id","patient_id") REFERENCES "app"."patients"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."messages" ADD CONSTRAINT "messages_member_fk" FOREIGN KEY ("clinic_id","member_id") REFERENCES "app"."memberships"("clinic_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."messages" ADD CONSTRAINT "messages_template_fk" FOREIGN KEY ("template_id") REFERENCES "app"."message_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "message_templates_clinic_id_idx" ON "app"."message_templates" USING btree ("clinic_id");--> statement-breakpoint
CREATE INDEX "messages_clinic_id_created_at_idx" ON "app"."messages" USING btree ("clinic_id","created_at");--> statement-breakpoint
CREATE INDEX "messages_patient_id_idx" ON "app"."messages" USING btree ("patient_id","created_at");--> statement-breakpoint
CREATE INDEX "messages_related_id_idx" ON "app"."messages" USING btree ("related_id") WHERE related_id is not null;--> statement-breakpoint
-- Hand-written: templates are clinic data (tenant policy); messages hold the
-- text sent to a patient and follow the PHI policy. K-032.
ALTER TABLE app.message_templates ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.message_templates FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY message_templates_tenant ON app.message_templates FOR ALL
  USING (clinic_id = app.current_clinic_id())
  WITH CHECK (clinic_id = app.current_clinic_id());--> statement-breakpoint
ALTER TABLE app.messages ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.messages FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY messages_select ON app.messages FOR SELECT
  USING (app.phi_access(clinic_id, false));--> statement-breakpoint
CREATE POLICY messages_insert ON app.messages FOR INSERT
  WITH CHECK (app.phi_access(clinic_id, true));--> statement-breakpoint
CREATE POLICY messages_update ON app.messages FOR UPDATE
  USING (app.phi_access(clinic_id, true))
  WITH CHECK (app.phi_access(clinic_id, true));--> statement-breakpoint
CREATE POLICY messages_delete ON app.messages FOR DELETE
  USING (app.phi_access(clinic_id, true));--> statement-breakpoint
CREATE TRIGGER message_templates_set_updated_at BEFORE UPDATE ON app.message_templates
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();--> statement-breakpoint
CREATE TRIGGER messages_set_updated_at BEFORE UPDATE ON app.messages
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
