ALTER TABLE "app"."treatment_catalog" ADD COLUMN "effect" text;--> statement-breakpoint
ALTER TABLE "app"."treatment_plan_items" ADD COLUMN "effect" text;--> statement-breakpoint
ALTER TABLE "app"."treatment_plan_items" ADD COLUMN "applied_finding_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."treatment_plan_items" ADD CONSTRAINT "treatment_plan_items_applied_finding_id_tooth_findings_id_fk" FOREIGN KEY ("applied_finding_id") REFERENCES "app"."tooth_findings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "treatment_plan_items_applied_finding_id_idx" ON "app"."treatment_plan_items" USING btree ("applied_finding_id") WHERE applied_finding_id is not null;--> statement-breakpoint
ALTER TABLE "app"."treatment_catalog" ADD CONSTRAINT "treatment_catalog_effect_check" CHECK ("app"."treatment_catalog"."effect" is null or "app"."treatment_catalog"."effect" in ('filling', 'root_canal', 'crown', 'bridge', 'implant', 'missing'));--> statement-breakpoint
ALTER TABLE "app"."treatment_plan_items" ADD CONSTRAINT "treatment_plan_items_effect_check" CHECK ("app"."treatment_plan_items"."effect" is null or "app"."treatment_plan_items"."effect" in ('filling', 'root_canal', 'crown', 'bridge', 'implant', 'missing'));--> statement-breakpoint

-- Hand-written: existing clinics get the chart effects of the default list
-- (same names as DEFAULT_TREATMENT_CATALOG). Custom entries stay without one.
UPDATE app.treatment_catalog c SET effect = d.effect
FROM (VALUES
  ('Kompozit dolgu', 'filling'), ('Cam iyonomer dolgu', 'filling'), ('İnley / onley', 'filling'),
  ('Süt dişi dolgusu', 'filling'),
  ('Kanal tedavisi (tek kanal)', 'root_canal'), ('Kanal tedavisi (iki kanal)', 'root_canal'),
  ('Kanal tedavisi (üç kanal)', 'root_canal'), ('Kanal tedavisi yenileme', 'root_canal'),
  ('Metal destekli porselen kron', 'crown'), ('Zirkonyum kron', 'crown'), ('E-max kron', 'crown'),
  ('İmplant üstü kron', 'crown'),
  ('Diş çekimi', 'missing'), ('Cerrahi diş çekimi', 'missing'), ('Gömülü diş çekimi', 'missing'),
  ('İmplant', 'implant')
) AS d(name, effect)
WHERE c.name = d.name AND c.effect IS NULL;--> statement-breakpoint
UPDATE app.treatment_plan_items i SET effect = c.effect
FROM app.treatment_catalog c
WHERE i.catalog_id = c.id AND i.clinic_id = c.clinic_id AND i.effect IS NULL AND c.effect IS NOT NULL;
