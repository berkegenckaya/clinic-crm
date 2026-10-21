ALTER TABLE "app"."treatment_catalog" DROP CONSTRAINT "treatment_catalog_scope_check";--> statement-breakpoint
ALTER TABLE "app"."clinics" ADD COLUMN "vertical" text DEFAULT 'dental' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."clinics" ADD CONSTRAINT "clinics_vertical_check" CHECK ("app"."clinics"."vertical" in ('dental', 'vet'));--> statement-breakpoint
ALTER TABLE "app"."treatment_catalog" ADD CONSTRAINT "treatment_catalog_scope_v2_check" CHECK ("app"."treatment_catalog"."scope" in ('tooth', 'surface', 'jaw', 'mouth', 'general'));--> statement-breakpoint
-- Hand-written (K-044): the kind of practice is fixed at signup; its clinical
-- tables and catalogue would not make sense under another vertical.
CREATE FUNCTION app.clinics_vertical_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.vertical IS DISTINCT FROM OLD.vertical THEN
    RAISE EXCEPTION 'clinic vertical is immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER clinics_vertical_guard BEFORE UPDATE OF vertical ON app.clinics
  FOR EACH ROW EXECUTE FUNCTION app.clinics_vertical_guard();
