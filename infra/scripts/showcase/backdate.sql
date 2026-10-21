-- Spreads what the API records as "now" over the past (K-047): vet services
-- over two months (vaccination charges take the vaccination date) and the
-- message history over two weeks.
--   psql -v email=<owner e-mail> -f infra/scripts/showcase/backdate.sql
\set ON_ERROR_STOP on
begin;
set local search_path = app, public;
select set_config('demo.email', :'email', true);
select setseed(0.4242);
create temp table sc on commit drop as
  select m.clinic_id, cl.vertical from users u
  join memberships m on m.user_id = u.id and m.role = 'owner'
  join clinics cl on cl.id = m.clinic_id
  where u.email = current_setting('demo.email') limit 1;

update treatment_plan_items i
set done_at = coalesce(
      (select (v.given_on + time '11:00') at time zone 'Europe/Istanbul' from vaccinations v
       where v.plan_item_id = i.id),
      now() - (floor(random() * 60) || ' days')::interval - (floor(random() * 8) || ' hours')::interval)
from sc
where sc.vertical = 'vet' and i.clinic_id = sc.clinic_id and i.status = 'done'
  and i.done_at > now() - interval '1 day';

update messages m
set created_at = t, updated_at = t, sent_at = case when m.sent_at is not null then t end
from sc, lateral (select now() - (floor(random() * 14) || ' days')::interval
                        - (floor(random() * 9) || ' hours')::interval as t) x
where m.clinic_id = sc.clinic_id and m.purpose <> 'appointment_reminder'
  and m.created_at > now() - interval '1 day';
commit;
