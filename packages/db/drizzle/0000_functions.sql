-- Helper functions that later tables and policies depend on.

-- Turkish-aware, accent-free normalisation for search (K-011).
-- lower() with the tr ICU collation maps I→ı and İ→i correctly; the ı→i
-- translate then lets "isik" match "IŞIK", "Işık" and "ışık".
CREATE FUNCTION app.normalize_search(input text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
RETURN translate(public.unaccent('public.unaccent'::regdictionary, lower(input COLLATE "tr-x-icu")), 'ı', 'i');
--> statement-breakpoint

-- Request context. The API sets these with SET LOCAL inside every transaction
-- (apps/api/src/db/tenant-tx.ts); RLS policies read them. Missing → NULL, which
-- matches no rows.
CREATE FUNCTION app.current_clinic_id() RETURNS uuid
LANGUAGE sql STABLE PARALLEL SAFE
RETURN nullif(current_setting('app.clinic_id', true), '')::uuid;
--> statement-breakpoint

CREATE FUNCTION app.current_actor_type() RETURNS text
LANGUAGE sql STABLE PARALLEL SAFE
RETURN coalesce(nullif(current_setting('app.actor_type', true), ''), 'anonymous');
--> statement-breakpoint

CREATE FUNCTION app.current_actor_id() RETURNS uuid
LANGUAGE sql STABLE PARALLEL SAFE
RETURN nullif(current_setting('app.actor_id', true), '')::uuid;
