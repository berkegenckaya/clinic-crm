ALTER TABLE "app"."patient_files" DROP CONSTRAINT "patient_files_kind_check";--> statement-breakpoint
ALTER TABLE "app"."patient_files" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "app"."patient_files" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "app"."patient_files" ADD COLUMN "thumb_key" text;--> statement-breakpoint
ALTER TABLE "app"."patient_files" ADD COLUMN "status" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."patient_files" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."patient_files" ADD CONSTRAINT "patient_files_kind_v2_check" CHECK ("app"."patient_files"."kind" in ('xray_panoramic', 'xray_periapical', 'xray_bitewing', 'xray_cephalometric', 'cbct', 'photo_intraoral', 'photo_extraoral', 'scan', 'document', 'consent', 'lab', 'other'));--> statement-breakpoint
ALTER TABLE "app"."patient_files" ADD CONSTRAINT "patient_files_status_check" CHECK ("app"."patient_files"."status" in ('pending', 'ready'));--> statement-breakpoint
-- Hand-written (K-035). RLS for patient_files has existed since 0002 (PHI policy).
CREATE TRIGGER patient_files_set_updated_at BEFORE UPDATE ON app.patient_files
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();--> statement-breakpoint
CREATE INDEX patient_files_clinic_id_created_at_idx ON app.patient_files (clinic_id, created_at);
