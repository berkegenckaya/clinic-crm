-- Row level security, support access, audit log (K-006, K-007, K-008).
--
-- Actor types (app.actor_type): 'user' (clinic staff), 'platform' (Super Admin),
-- 'system' (worker), 'anonymous' (login / signup / invitation flows).
--
-- Identity tables (users, sessions, email_tokens, platform_admins,
-- platform_sessions) have no clinic and are only touched by the identity
-- module, so they are not under RLS.

-------------------------------------------------------------------------------
-- updated_at maintenance
-------------------------------------------------------------------------------
CREATE FUNCTION app.set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
--> statement-breakpoint

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','clinics','branches','memberships','doctor_profiles','units',
                           'platform_admins','patients'] LOOP
    EXECUTE format('CREATE TRIGGER %I_set_updated_at BEFORE UPDATE ON app.%I
                    FOR EACH ROW EXECUTE FUNCTION app.set_updated_at()', t, t);
  END LOOP;
END $$;
--> statement-breakpoint

-------------------------------------------------------------------------------
-- Support access (platform → clinic, time boxed)
-------------------------------------------------------------------------------
-- SECURITY DEFINER: runs as the table owner. support_access_grants has RLS
-- enabled but not forced, so the owner can always check grants.
CREATE FUNCTION app.has_support_grant(target_clinic uuid, need_write boolean)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
RETURN EXISTS (
  SELECT 1 FROM app.support_access_grants g
  WHERE g.clinic_id = target_clinic
    AND (g.platform_admin_id IS NULL OR g.platform_admin_id = app.current_actor_id())
    AND g.revoked_at IS NULL
    AND g.expires_at > now()
    AND (NOT need_write OR g.scope = 'write')
);
--> statement-breakpoint

-- Patient data (PHI) is visible only inside the current clinic; platform
-- admins additionally need an active grant of the right scope.
CREATE FUNCTION app.phi_access(row_clinic uuid, need_write boolean) RETURNS boolean
LANGUAGE sql STABLE
RETURN row_clinic = app.current_clinic_id()
   AND app.current_actor_type() IN ('user', 'system', 'platform')
   AND (app.current_actor_type() <> 'platform' OR app.has_support_grant(row_clinic, need_write));
--> statement-breakpoint

-------------------------------------------------------------------------------
-- Tenant tables
-------------------------------------------------------------------------------
ALTER TABLE app.clinics ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.clinics FORCE ROW LEVEL SECURITY;
CREATE POLICY clinics_select ON app.clinics FOR SELECT USING (
  id = app.current_clinic_id()
  OR app.current_actor_type() = 'platform'
  OR (app.current_actor_type() = 'user' AND EXISTS (
        SELECT 1 FROM app.memberships m
        WHERE m.clinic_id = clinics.id AND m.user_id = app.current_actor_id() AND m.is_active))
);
CREATE POLICY clinics_insert ON app.clinics FOR INSERT WITH CHECK (
  app.current_actor_type() IN ('user', 'anonymous', 'system')
);
CREATE POLICY clinics_update ON app.clinics FOR UPDATE
  USING (id = app.current_clinic_id() OR app.current_actor_type() = 'platform')
  WITH CHECK (id = app.current_clinic_id() OR app.current_actor_type() = 'platform');
--> statement-breakpoint

ALTER TABLE app.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.memberships FORCE ROW LEVEL SECURITY;
-- A user must see their own memberships across clinics (clinic switcher)
-- before a clinic is selected.
CREATE POLICY memberships_select ON app.memberships FOR SELECT USING (
  clinic_id = app.current_clinic_id()
  OR (app.current_actor_type() = 'user' AND user_id = app.current_actor_id())
  OR app.current_actor_type() = 'platform'
);
CREATE POLICY memberships_write ON app.memberships FOR ALL
  USING (clinic_id = app.current_clinic_id() AND app.current_actor_type() <> 'platform')
  WITH CHECK (clinic_id = app.current_clinic_id() AND app.current_actor_type() <> 'platform');
--> statement-breakpoint

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['branches','units','doctor_profiles','clinic_counters','invitations'] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I_tenant ON app.%I FOR ALL
                    USING (clinic_id = app.current_clinic_id())
                    WITH CHECK (clinic_id = app.current_clinic_id())', t, t);
  END LOOP;
END $$;
--> statement-breakpoint

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['patients','patient_anamnesis','patient_files'] LOOP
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

-- Not forced: has_support_grant() (owner) must always be able to read it.
ALTER TABLE app.support_access_grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY support_access_grants_select ON app.support_access_grants FOR SELECT USING (
  clinic_id = app.current_clinic_id()
  OR (app.current_actor_type() = 'platform'
      AND (platform_admin_id IS NULL OR platform_admin_id = app.current_actor_id()))
);
-- Only clinic staff grant or revoke; never the platform itself.
CREATE POLICY support_access_grants_write ON app.support_access_grants FOR ALL
  USING (clinic_id = app.current_clinic_id() AND app.current_actor_type() = 'user')
  WITH CHECK (clinic_id = app.current_clinic_id() AND app.current_actor_type() = 'user');
--> statement-breakpoint

-------------------------------------------------------------------------------
-- Lookups needed before a clinic context exists
-------------------------------------------------------------------------------
CREATE FUNCTION app.find_invitation(p_token_hash text)
RETURNS TABLE (id uuid, clinic_id uuid, email citext, role text, branch_ids uuid[],
               expires_at timestamptz, accepted_at timestamptz, revoked_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, public, pg_temp
AS $$
  SELECT i.id, i.clinic_id, i.email, i.role, i.branch_ids, i.expires_at, i.accepted_at, i.revoked_at
  FROM app.invitations i WHERE i.token_hash = p_token_hash
$$;
--> statement-breakpoint

-- Gapless per-clinic counters (patient file number …). Runs as invoker, so the
-- clinic_counters RLS policy applies.
CREATE FUNCTION app.next_counter(p_clinic uuid, p_name text) RETURNS bigint
LANGUAGE sql VOLATILE
AS $$
  INSERT INTO app.clinic_counters AS c (clinic_id, name, value) VALUES (p_clinic, p_name, 1)
  ON CONFLICT (clinic_id, name) DO UPDATE SET value = c.value + 1
  RETURNING value
$$;
--> statement-breakpoint

-------------------------------------------------------------------------------
-- Audit log: append-only, monthly partitions
-------------------------------------------------------------------------------
CREATE TABLE app.audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  clinic_id uuid,
  actor_type text NOT NULL CHECK (actor_type IN ('user', 'platform', 'system', 'anonymous')),
  actor_id uuid,
  action text NOT NULL,
  entity_type text,
  entity_id uuid,
  patient_id uuid,
  ip inet,
  meta jsonb NOT NULL DEFAULT '{}',
  CONSTRAINT audit_log_pkey PRIMARY KEY (id, occurred_at)
) PARTITION BY RANGE (occurred_at);
--> statement-breakpoint

CREATE INDEX audit_log_clinic_idx ON app.audit_log (clinic_id, occurred_at DESC);
CREATE INDEX audit_log_patient_idx ON app.audit_log (patient_id, occurred_at DESC) WHERE patient_id IS NOT NULL;
CREATE TABLE app.audit_log_default PARTITION OF app.audit_log DEFAULT;
--> statement-breakpoint

-- Creates the partitions for this month and the next `months_ahead` months.
-- Called by this migration and monthly by the worker.
CREATE FUNCTION app.ensure_audit_partitions(months_ahead int DEFAULT 3) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  m date := date_trunc('month', now())::date;
  part text;
BEGIN
  FOR i IN 0..months_ahead LOOP
    part := format('audit_log_%s', to_char(m, 'YYYY_MM'));
    IF to_regclass('app.' || part) IS NULL THEN
      EXECUTE format('CREATE TABLE app.%I PARTITION OF app.audit_log
                      FOR VALUES FROM (%L) TO (%L)', part, m, (m + interval '1 month')::date);
      -- Partitions are only reachable through the parent.
      EXECUTE format('REVOKE ALL ON app.%I FROM clinic_app, clinic_readonly', part);
    END IF;
    m := (m + interval '1 month')::date;
  END LOOP;
END $$;
--> statement-breakpoint

SELECT app.ensure_audit_partitions(3);
--> statement-breakpoint

REVOKE ALL ON app.audit_log_default FROM clinic_app, clinic_readonly;
REVOKE UPDATE, DELETE, TRUNCATE ON app.audit_log FROM clinic_app, clinic_readonly;
-- The worker calls ensure_audit_partitions() monthly as clinic_app.
REVOKE EXECUTE ON FUNCTION app.ensure_audit_partitions(int) FROM PUBLIC, clinic_readonly;
--> statement-breakpoint

ALTER TABLE app.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.audit_log FORCE ROW LEVEL SECURITY;
-- Clinics see everything that happened in their clinic, including support
-- access by the platform team. Audit rows never contain PHI, only ids.
CREATE POLICY audit_log_select ON app.audit_log FOR SELECT USING (
  clinic_id = app.current_clinic_id() OR app.current_actor_type() = 'platform'
);
CREATE POLICY audit_log_insert ON app.audit_log FOR INSERT WITH CHECK (
  clinic_id IS NULL OR clinic_id = app.current_clinic_id()
);
