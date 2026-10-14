-- app.find_invitation() runs as the table owner before any clinic is selected
-- (invitation acceptance). With FORCE, RLS applied to the owner too and the
-- lookup found nothing. RLS stays enabled for clinic_app; same pattern as
-- support_access_grants.
ALTER TABLE app.invitations NO FORCE ROW LEVEL SECURITY;
