-- Team of the vet showcase clinic (K-047): staff accounts can only be created
-- by invitation through the API, so they are inserted here (superuser, local only).
--   psql -v email=vitrin-vet@klinik.test -f infra/scripts/showcase/vet-team.sql
\set ON_ERROR_STOP on
begin;
set local search_path = app, public;
select set_config('demo.email', :'email', true);

do $$
declare
  c uuid; owner_m uuid; pw text; u uuid; m uuid;
begin
  select m2.clinic_id, m2.id, u2.password_hash into c, owner_m, pw
  from users u2 join memberships m2 on m2.user_id = u2.id and m2.role = 'owner'
  where u2.email = current_setting('demo.email') limit 1;
  if c is null then raise exception 'Klinik sahibi bulunamadı'; end if;
  if exists (select 1 from memberships where clinic_id = c and role <> 'owner') then
    raise notice 'Ekip zaten var, atlandı.';
    return;
  end if;

  update branches set name = 'Merkez (Moda)', phone_e164 = '+902163450012',
    address = 'Caferağa Mah. Moda Cad. No: 64, Kadıköy / İstanbul',
    working_hours = '{"1":[{"open":"09:00","close":"20:00"}],"2":[{"open":"09:00","close":"20:00"}],
      "3":[{"open":"09:00","close":"20:00"}],"4":[{"open":"09:00","close":"20:00"}],
      "5":[{"open":"09:00","close":"20:00"}],"6":[{"open":"10:00","close":"17:00"}]}'
  where clinic_id = c;

  insert into doctor_profiles (membership_id, clinic_id, title, specialty, calendar_color, commission_rate_bp)
  values (owner_m, c, 'Vet. Hek.', 'İç hastalıkları', '#2563eb', null)
  on conflict (membership_id) do nothing;

  insert into users (email, password_hash, full_name, phone_e164, email_verified_at)
  values ('vitrin-vet.ece@klinik.test', pw, 'Ece Korkmaz', '+905321119900', now()) returning id into u;
  insert into memberships (clinic_id, user_id, role) values (c, u, 'doctor') returning id into m;
  insert into doctor_profiles values (m, c, 'Vet. Hek.', 'Cerrahi', '#16a34a', 3000);

  insert into users (email, password_hash, full_name, phone_e164, email_verified_at)
  values ('vitrin-vet.kaan@klinik.test', pw, 'Kaan Demir', '+905332228811', now()) returning id into u;
  insert into memberships (clinic_id, user_id, role) values (c, u, 'doctor') returning id into m;
  insert into doctor_profiles values (m, c, 'Vet. Hek.', 'Egzotik hayvanlar', '#ea580c', 3000);

  insert into users (email, password_hash, full_name, phone_e164, email_verified_at)
  values ('vitrin-vet.selin@klinik.test', pw, 'Selin Uçar', '+905443337722', now()) returning id into u;
  insert into memberships (clinic_id, user_id, role) values (c, u, 'assistant');
end $$;
commit;
