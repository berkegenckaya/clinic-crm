CREATE TABLE "app"."notification_states" (
	"clinic_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"key" text NOT NULL,
	"read_at" timestamp with time zone,
	"snoozed_until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_states_pkey" PRIMARY KEY("membership_id","key")
);
--> statement-breakpoint
ALTER TABLE "app"."notification_states" ADD CONSTRAINT "notification_states_membership_fk" FOREIGN KEY ("clinic_id","membership_id") REFERENCES "app"."memberships"("clinic_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Hand-written: a member's own read/snooze marks; tenant policy (K-025).
ALTER TABLE app.notification_states ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE app.notification_states FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY notification_states_tenant ON app.notification_states FOR ALL
  USING (clinic_id = app.current_clinic_id())
  WITH CHECK (clinic_id = app.current_clinic_id());--> statement-breakpoint
CREATE TRIGGER notification_states_set_updated_at BEFORE UPDATE ON app.notification_states
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
