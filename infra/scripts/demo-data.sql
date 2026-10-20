-- Fills a freshly signed-up clinic with realistic FAKE data (local / demo only):
-- team, second branch, units, catalog prices, ~260 patients with anamnesis,
-- findings, treatment plans, ~3 months of appointments, payments, instalments,
-- expenses, stock and sent messages. Run as a superuser (bypasses RLS):
--
--   pnpm local:demo-data        (dev DB, after `pnpm local:demo`)
--   pnpm prod:local:demo-data   (prod-local rehearsal stack)
--   other account: psql -v email=<owner e-mail> -f infra/scripts/demo-data.sql
--
-- Refuses to run when the clinic already has patients. Staff accounts get the
-- owner's password (each enrols their own 2FA on first login).
\set ON_ERROR_STOP on
\if :{?email}
\else
  \set email demo@klinik.test
\endif

begin;
set local search_path = app, public;
select set_config('demo.email', :'email', true);
select setseed(0.4242);

do $$
declare
  v_email text := current_setting('demo.email');
  c uuid; owner_u uuid; owner_m uuid; pw text;
  b1 uuid; b2 uuid;
  m_elif uuid; m_mert uuid; m_selin uuid; m_zeynep uuid; m_burak uuid;
  u uuid; u_m1 uuid; u_m2 uuid; u_m3 uuid; u_k1 uuid; u_k2 uuid;
  tz constant text := 'Europe/Istanbul';
  today date := (now() at time zone 'Europe/Istanbul')::date;
  n_pat constant int := 260;
  fem text[] := array['Ayşe','Fatma','Zeynep','Elif','Merve','Esra','Büşra','Selin','Deniz','Ece',
    'Gizem','Hande','İrem','Melis','Nur','Özge','Pınar','Seda','Tuğba','Yasemin','Derya','Ebru','Sibel','Cansu'];
  mal text[] := array['Mehmet','Mustafa','Ahmet','Ali','Hüseyin','Hasan','İbrahim','Murat','Emre','Burak',
    'Can','Cem','Deniz','Efe','Kaan','Onur','Serkan','Tolga','Umut','Volkan','Barış','Oğuz','Selim','Kerem'];
  lastn text[] := array['Yılmaz','Kaya','Demir','Şahin','Çelik','Yıldız','Yıldırım','Öztürk','Aydın','Özdemir',
    'Arslan','Doğan','Kılıç','Aslan','Çetin','Kara','Koç','Kurt','Özkan','Şimşek','Polat','Korkmaz','Karaca',
    'Erdoğan','Güneş','Aksoy','Tekin','Bulut','Uçar','Ateş'];
  sources text[] := array['walk_in','walk_in','referral','referral','referral','instagram','instagram','google','google','website','other'];
  methods text[] := array['card','card','card','card','cash','cash','cash','transfer','transfer'];
  conds text[] := array['hypertension','diabetes','asthma','thyroid','heart_disease','osteoporosis','psychiatric'];
  alls text[] := array['penicillin','nsaid','latex','local_anesthetic'];
  kinds text[] := array['caries','caries','caries','filling','filling','root_canal','crown','missing','missing','implant','fracture','impacted'];
  molars int[] := array[16,17,26,27,36,37,46,47];
  premolars int[] := array[14,15,24,25,34,35,44,45,16,26,36,46];
  titles text[] := array['Muayene','Kontrol','Dolgu','Kanal tedavisi','Diş taşı temizliği','Ölçü','Prova',
    'İmplant kontrolü','Plak kontrolü','Çekim','Beyazlatma','Konsültasyon','Kron simantasyonu'];
  i int; k int; j int; r float; sc int;
  pid uuid; p_created timestamptz; p_branch uuid; p_first text; p_last text; p_gender text; p_phone text;
  plan uuid; plan_doc uuid; plan_status text; approved timestamptz; t_done timestamptz;
  names text[]; teeth int[]; jaws text[]; t1 int;
  cat record; item uuid; disc bigint; pay_mode int; amt bigint; total bigint; inst uuid;
  d date; t timestamptz; dur int; dow int; unit_doc record; fill float; st text; appt uuid; close_min int;
  it record; exp_id uuid;
begin
  select u2.id, m.clinic_id, m.id, u2.password_hash into owner_u, c, owner_m, pw
  from users u2 join memberships m on m.user_id = u2.id and m.role = 'owner'
  where u2.email = v_email limit 1;
  if c is null then raise exception 'Klinik sahibi bulunamadı: %', v_email; end if;
  if exists (select 1 from patients where clinic_id = c) then
    raise exception 'Bu klinikte zaten hasta var; demo veri eklenmedi.';
  end if;

  -- Branches and units ---------------------------------------------------------
  select id into b1 from branches where clinic_id = c order by created_at limit 1;
  update branches set name = 'Merkez (Nişantaşı)', phone_e164 = '+902122345678',
    address = 'Teşvikiye Mah. Valikonağı Cad. No: 42 Kat: 3, Şişli / İstanbul',
    working_hours = '{"1":[{"open":"09:00","close":"19:00"}],"2":[{"open":"09:00","close":"19:00"}],
      "3":[{"open":"09:00","close":"19:00"}],"4":[{"open":"09:00","close":"19:00"}],
      "5":[{"open":"09:00","close":"19:00"}],"6":[{"open":"10:00","close":"16:00"}]}'
  where id = b1;
  insert into branches (clinic_id, name, phone_e164, address, working_hours)
  values (c, 'Kadıköy', '+902163456789', 'Caferağa Mah. Moda Cad. No: 118 Kat: 1, Kadıköy / İstanbul',
    '{"1":[{"open":"10:00","close":"19:00"}],"2":[{"open":"10:00","close":"19:00"}],
      "3":[{"open":"10:00","close":"19:00"}],"4":[{"open":"10:00","close":"19:00"}],
      "5":[{"open":"10:00","close":"19:00"}]}')
  returning id into b2;
  insert into units (clinic_id, branch_id, name) values (c, b1, 'Ünite 1') returning id into u_m1;
  insert into units (clinic_id, branch_id, name) values (c, b1, 'Ünite 2') returning id into u_m2;
  insert into units (clinic_id, branch_id, name) values (c, b1, 'Ünite 3') returning id into u_m3;
  insert into units (clinic_id, branch_id, name) values (c, b2, 'Ünite 1') returning id into u_k1;
  insert into units (clinic_id, branch_id, name) values (c, b2, 'Ünite 2') returning id into u_k2;

  -- Team -------------------------------------------------------------------------
  insert into doctor_profiles (membership_id, clinic_id, title, specialty, calendar_color, commission_rate_bp)
  values (owner_m, c, 'Dr. Dt.', 'Protetik Diş Tedavisi', '#2563eb', null)
  on conflict (membership_id) do nothing;

  insert into users (email, password_hash, full_name, phone_e164, email_verified_at)
  values ('elif.yildiz@klinik.test', pw, 'Elif Yıldız', '+905321112233', now()) returning id into u;
  insert into memberships (clinic_id, user_id, role) values (c, u, 'doctor') returning id into m_elif;
  insert into doctor_profiles values (m_elif, c, 'Uzm. Dt.', 'Ortodonti', '#db2777', 3500);

  insert into users (email, password_hash, full_name, phone_e164, email_verified_at)
  values ('mert.kaya@klinik.test', pw, 'Mert Kaya', '+905332223344', now()) returning id into u;
  insert into memberships (clinic_id, user_id, role) values (c, u, 'doctor') returning id into m_mert;
  insert into doctor_profiles values (m_mert, c, 'Dr. Dt.', 'Ağız, Diş ve Çene Cerrahisi', '#16a34a', 4000);

  insert into users (email, password_hash, full_name, phone_e164, email_verified_at)
  values ('selin.aksoy@klinik.test', pw, 'Selin Aksoy', '+905443334455', now()) returning id into u;
  insert into memberships (clinic_id, user_id, role, branch_ids) values (c, u, 'doctor', array[b2]) returning id into m_selin;
  insert into doctor_profiles values (m_selin, c, 'Dt.', 'Endodonti', '#ea580c', 3000);

  insert into users (email, password_hash, full_name, phone_e164, email_verified_at)
  values ('zeynep.arslan@klinik.test', pw, 'Zeynep Arslan', '+905554445566', now()) returning id into u;
  insert into memberships (clinic_id, user_id, role) values (c, u, 'assistant') returning id into m_zeynep;

  insert into users (email, password_hash, full_name, phone_e164, email_verified_at)
  values ('burak.celik@klinik.test', pw, 'Burak Çelik', '+905365556677', now()) returning id into u;
  insert into memberships (clinic_id, user_id, role) values (c, u, 'accountant') returning id into m_burak;

  -- Catalog prices (TL → kuruş) ---------------------------------------------------
  update treatment_catalog tc set price = v.p::bigint * 100
  from (values ('Muayene',1000),('Kontrol muayenesi',500),('Konsültasyon',750),('Periapikal röntgen',300),
    ('Panoramik röntgen',800),('Bite-wing röntgen',400),('Konik ışınlı BT (CBCT)',2500),('Diş taşı temizliği',2000),
    ('Polisaj',750),('Flor uygulaması',750),('Fissür örtücü',900),('Kompozit dolgu',3500),('Cam iyonomer dolgu',2000),
    ('İnley / onley',9000),('Fiber post',2500),('Kanal tedavisi (tek kanal)',5000),('Kanal tedavisi (iki kanal)',6500),
    ('Kanal tedavisi (üç kanal)',8000),('Kanal tedavisi yenileme',9000),('Subgingival küretaj',2500),('Gingivektomi',1500),
    ('Flap operasyonu',6000),('Diş çekimi',1500),('Cerrahi diş çekimi',3000),('Gömülü diş çekimi',5000),
    ('Apikal rezeksiyon',6000),('İmplant',30000),('Kemik grefti',9000),('Sinüs lifting',20000),('İmplant üstü kron',12000),
    ('Metal destekli porselen kron',7000),('Zirkonyum kron',12000),('E-max kron',14000),('Geçici kron',1500),
    ('Tam protez',25000),('Bölümlü protez',20000),('Gece plağı',4000),('Ofis tipi beyazlatma',8000),
    ('Ev tipi beyazlatma',5000),('Porselen lamina',15000),('Kompozit lamina',6000),('Sabit ortodontik tedavi',70000),
    ('Şeffaf plak tedavisi',110000),('Pekiştirme apareyi',5000),('Süt dişi dolgusu',1800),('Amputasyon (pulpotomi)',2500),
    ('Yer tutucu',3000)) v(n, p)
  where tc.clinic_id = c and tc.name = v.n;

  -- Payments are collected first and inserted in date order (receipt numbers).
  create temp table demo_pay (patient_id uuid, branch_id uuid, plan_id uuid, method text, amount bigint,
    paid_at timestamptz, collected_by uuid, notes text) on commit drop;

  -- Patients ------------------------------------------------------------------------
  for i in 1..n_pat loop
    p_gender := case when random() < 0.55 then 'female' else 'male' end;
    p_first := case when p_gender = 'female' then fem[1 + floor(random() * array_length(fem, 1))::int]
                    else mal[1 + floor(random() * array_length(mal, 1))::int] end;
    p_last := lastn[1 + floor(random() * array_length(lastn, 1))::int];
    p_phone := '+905' || (30 + floor(random() * 26))::int || lpad(floor(random() * 10000000)::int::text, 7, '0');
    -- Oldest patients first so file numbers follow registration order.
    p_created := now() - ((n_pat - i) * 200.0 / n_pat) * interval '1 day' - random() * interval '5 hours';
    p_branch := case when random() < 0.75 then b1 else b2 end;

    insert into patients (clinic_id, file_no, first_name, last_name, phone_e164, email, birth_date, gender,
      address, source, referred_by, notes, kvkk_consent_at, marketing_consent_at, created_by, created_at, updated_at)
    values (c, next_counter(c, 'patient_file_no'), p_first, p_last, p_phone,
      case when random() < 0.5 then
        translate(lower(translate(p_first || '.' || p_last, 'İ', 'I')), 'çğıöşüâ', 'cgiosua') || '@example.com' end,
      today - ((7 + floor(random() * 65)) * 365 + floor(random() * 365))::int,
      p_gender,
      case when p_branch = b1 then 'Şişli / İstanbul' else 'Kadıköy / İstanbul' end,
      sources[1 + floor(random() * array_length(sources, 1))::int],
      null,
      case when random() < 0.12 then
        (array['Diş hekimi korkusu var, sakin anlatım tercih ediyor.','Randevuları öğleden sonra tercih ediyor.',
          'Sigortalı, faturayı şirkete kestiriyor.','Hafif bulantı refleksi var.'])[1 + floor(random() * 4)::int] end,
      p_created, case when random() < 0.6 then p_created end, owner_u, p_created, p_created)
    returning id into pid;

    -- Anamnesis
    if random() < 0.7 then
      insert into patient_anamnesis (clinic_id, patient_id, data, recorded_by, created_at)
      values (c, pid, jsonb_strip_nulls(jsonb_build_object(
        'conditions', case when random() < 0.35 then jsonb_build_array(conds[1 + floor(random() * 7)::int]) else '[]'::jsonb end,
        'allergies', case when random() < 0.15 then jsonb_build_array(alls[1 + floor(random() * 4)::int]) else '[]'::jsonb end,
        'medications', case when random() < 0.2 then (array['Beloc 50 mg','Glifor 1000 mg','Euthyrox 50 mcg','Coraspin 100 mg'])[1 + floor(random() * 4)::int] end,
        'anticoagulant', random() < 0.05, 'bisphosphonate', false,
        'pregnant', p_gender = 'female' and random() < 0.04, 'breastfeeding', false,
        'smoker', random() < 0.3, 'alcohol', random() < 0.15)), owner_u, p_created + interval '10 minutes');
    end if;

    -- Odontogram findings
    if random() < 0.75 then
      for k in 1..(1 + floor(random() * 4))::int loop
        insert into tooth_findings (clinic_id, patient_id, tooth, kind, surfaces, created_by, created_at, updated_at)
        values (c, pid, (1 + floor(random() * 4)) * 10 + 1 + floor(random() * 7),
          kinds[1 + floor(random() * array_length(kinds, 1))::int], '{}', owner_u,
          p_created + interval '20 minutes', p_created + interval '20 minutes');
      end loop;
    end if;

    -- Treatment plan (most patients)
    continue when random() > 0.7;
    plan_doc := case when p_branch = b2 then (array[m_selin, m_mert])[1 + floor(random() * 2)::int]
                     else (array[owner_m, owner_m, m_elif, m_mert])[1 + floor(random() * 4)::int] end;
    sc := 1 + floor(random() * 10)::int;
    if plan_doc = m_elif and random() < 0.6 then sc := 6; end if;
    if plan_doc = m_mert and random() < 0.6 then sc := 4; end if;
    jaws := '{}';
    case sc
      when 1 then names := array['Muayene','Panoramik röntgen','Diş taşı temizliği','Polisaj']; teeth := array[null,null,null,null]::int[];
      when 2 then names := array['Muayene','Kompozit dolgu','Kompozit dolgu'];
        teeth := array[null, premolars[1 + floor(random() * 12)::int], premolars[1 + floor(random() * 12)::int]];
      when 3 then t1 := molars[1 + floor(random() * 8)::int];
        names := array['Periapikal röntgen','Kanal tedavisi (üç kanal)','Fiber post','Zirkonyum kron']; teeth := array[t1,t1,t1,t1];
      when 4 then t1 := molars[1 + floor(random() * 8)::int];
        names := array['Panoramik röntgen','Diş çekimi','Kemik grefti','İmplant','İmplant üstü kron']; teeth := array[null,t1,t1,t1,t1];
      when 5 then names := array['Diş taşı temizliği','Ofis tipi beyazlatma']; teeth := array[null,null]::int[];
      when 6 then names := array['Konsültasyon','Panoramik röntgen','Şeffaf plak tedavisi','Pekiştirme apareyi'];
        teeth := array[null,null,null,null]::int[]; jaws := array[null,null,null,'lower'];
      when 7 then names := array['Kompozit lamina','Kompozit lamina','Kompozit lamina','Kompozit lamina']; teeth := array[12,11,21,22];
      when 8 then names := array['Panoramik röntgen','Gömülü diş çekimi','Gömülü diş çekimi']; teeth := array[null,38,48];
      when 9 then names := array['Muayene','Subgingival küretaj','Subgingival küretaj','Diş taşı temizliği'];
        teeth := array[null,null,null,null]::int[]; jaws := array[null,'upper','lower',null];
      else t1 := premolars[1 + floor(random() * 12)::int];
        names := array['Muayene','Kanal tedavisi (tek kanal)','Kompozit dolgu']; teeth := array[null,t1,t1];
    end case;

    r := random();
    plan_status := case when r < 0.8 then 'approved' when r < 0.95 then 'draft' else 'rejected' end;
    t := p_created + interval '1 hour';
    approved := case when plan_status = 'approved' then t + random() * interval '3 days' end;
    if approved > now() then approved := now() - interval '1 hour'; end if;
    insert into treatment_plans (clinic_id, patient_id, name, status, doctor_id, approved_at, created_by, created_at, updated_at)
    values (c, pid, case sc when 4 then 'İmplant planı' when 6 then 'Ortodonti planı' when 7 then 'Gülüş tasarımı'
      when 3 then 'Kanal + kron' when 8 then '20 yaş dişleri' when 9 then 'Diş eti tedavisi' else 'Tedavi planı' end,
      plan_status, plan_doc, approved, owner_u, t, coalesce(approved, t))
    returning id into plan;

    disc := 0;
    pay_mode := case when random() < 0.6 then 1 when random() < 0.65 then 2 when random() < 0.7 then 3 else 4 end;
    t_done := approved;
    for k in 1..array_length(names, 1) loop
      select id, price, scope, effect into cat from treatment_catalog where clinic_id = c and name = names[k];
      t_done := case when t_done is null then null else t_done + (2 + random() * 10) * interval '1 day' end;
      if t_done is not null then
        -- Within opening hours of the day it falls on.
        t_done := date_trunc('day', t_done at time zone tz) + (10 + floor(random() * 8)) * interval '1 hour';
        t_done := t_done at time zone tz;
      end if;
      st := case when t_done is not null and t_done < now() and random() < 0.92 then 'done' else 'planned' end;
      if plan_status = 'rejected' then st := 'cancelled'; end if;
      disc := case when sc in (4, 6, 7) and random() < 0.5 then (cat.price / 10 / 10000) * 10000 else 0 end;
      insert into treatment_plan_items (clinic_id, plan_id, catalog_id, name, tooth, surfaces, jaw, price, status,
        done_at, done_by, effect, discount, created_at, updated_at)
      values (c, plan, cat.id, names[k], teeth[k],
        case when cat.scope = 'surface' then (array['{O}','{M,O}','{O,D}','{M,O,D}'])[1 + floor(random() * 4)::int]::text[] else '{}' end,
        case when cat.scope = 'jaw' then coalesce(jaws[k], (array['upper','lower'])[1 + floor(random() * 2)::int]) end,
        cat.price, st, case when st = 'done' then t_done end, case when st = 'done' then plan_doc end,
        cat.effect, disc, t, coalesce(case when st = 'done' then t_done end, t))
      returning id into item;

      if st = 'done' and sc <> 6 then
        amt := cat.price - disc;
        -- 1 = pays in full, 2 = pays part, 3 = owes, 4 = pays more upfront (advance)
        if pay_mode = 2 then amt := (amt * (4 + floor(random() * 4))::int / 10 / 10000) * 10000; end if;
        if pay_mode = 4 then amt := amt + 500000; end if;
        if pay_mode <> 3 and amt > 0 then
          insert into demo_pay values (pid, p_branch, plan, methods[1 + floor(random() * 9)::int], amt,
            t_done + interval '40 minutes', (array[m_zeynep, m_zeynep, owner_m])[1 + floor(random() * 3)::int], null);
        end if;
      end if;
    end loop;

    -- Orthodontics: paid in monthly instalments.
    if sc = 6 and plan_status = 'approved' then
      select sum(price - discount) into total from treatment_plan_items where plan_id = plan and status = 'done';
      if total > 0 then
        insert into installment_plans (clinic_id, patient_id, total, starts_at, notes, created_by, created_at, updated_at)
        values (c, pid, total, approved, '10 taksit, her ayın aynı günü', owner_u, approved, approved) returning id into inst;
        for k in 1..10 loop
          insert into installments (clinic_id, plan_id, seq, due_date, amount)
          values (c, inst, k, ((approved at time zone tz)::date + ((k - 1) || ' months')::interval)::date,
            case when k < 10 then (total / 10 / 100) * 100 else total - 9 * ((total / 10 / 100) * 100) end);
        end loop;
        -- Paid instalments whose due date has passed, except a late one now and then.
        insert into demo_pay
        select pid, p_branch, plan, 'transfer', amount, (due_date + time '11:30') at time zone tz, m_burak, k_seq::text || '. taksit'
        from (select i2.amount, i2.due_date, i2.seq as k_seq from installments i2 where i2.plan_id = inst) x
        where due_date < today and not (due_date > today - 35 and random() < 0.4);
      end if;
    end if;
  end loop;

  -- Receipt numbers follow payment dates; one cancelled receipt for realism.
  insert into payments (clinic_id, patient_id, branch_id, plan_id, kind, method, amount, paid_at, receipt_no,
    collected_by, created_by, created_at, updated_at, notes)
  select c, patient_id, branch_id, plan_id, 'payment', method, amount, paid_at,
         row_number() over (order by paid_at), collected_by, owner_u, paid_at, paid_at, notes
  from demo_pay;
  insert into clinic_counters (clinic_id, name, value)
  values (c, 'receipt_no', (select count(*) from demo_pay))
  on conflict (clinic_id, name) do update set value = excluded.value;
  update payments set cancelled_at = paid_at + interval '5 minutes', cancelled_by = owner_m,
    cancel_reason = 'Yanlış tutar girildi'
  where id = (select id from payments where clinic_id = c and method = 'card' order by paid_at desc offset 7 limit 1);

  -- Appointments: last 8 weeks + next 3 weeks ------------------------------------------
  for d in select generate_series(today - 56, today + 21, interval '1 day')::date loop
    dow := extract(isodow from d);
    continue when dow = 7;
    for unit_doc in
      select * from (values
        (b1, u_m1, owner_m, true), (b1, u_m2, m_elif, dow <> 3), (b1, u_m3, m_mert, dow in (1, 3, 5, 6)),
        (b2, u_k1, m_selin, dow <= 5), (b2, u_k2, m_mert, dow in (2, 4))) v(branch, unit, doc, works)
    loop
      continue when not unit_doc.works or (unit_doc.branch = b2 and dow = 6);
      fill := case when d < today then 0.62 when d <= today + 7 then 0.5 else 0.25 end;
      t := (d + time '09:00') at time zone tz;
      if unit_doc.branch = b2 then t := (d + time '10:00') at time zone tz; end if;
      if dow = 6 then t := (d + time '10:00') at time zone tz; end if;
      close_min := case when dow = 6 then 16 * 60 else 19 * 60 end;
      while extract(hour from t at time zone tz) * 60 + extract(minute from t at time zone tz) < close_min - 30 loop
        dur := (array[30, 30, 45, 45, 60, 60, 90])[1 + floor(random() * 7)::int];
        if extract(hour from t at time zone tz) = 13 and random() < 0.7 then
          t := t + interval '1 hour'; continue;  -- lunch
        end if;
        if random() < fill then
          select p.id into pid from patients p
          where p.clinic_id = c and p.created_at <= (d + time '20:00') at time zone tz
          order by (exists (select 1 from treatment_plans tp where tp.patient_id = p.id and tp.doctor_id = unit_doc.doc)) desc,
                   random()
          limit 1 offset floor(random() * 4)::int;
          if pid is not null then
            r := random();
            st := case
              when t + dur * interval '1 minute' <= now() then
                case when r < 0.86 then 'completed' when r < 0.93 then 'no_show' else 'cancelled' end
              else case when r < 0.94 then 'scheduled' else 'cancelled' end end;
            insert into appointments (clinic_id, branch_id, unit_id, patient_id, doctor_id, starts_at, ends_at,
              status, title, notes, created_by, created_at, updated_at)
            values (c, unit_doc.branch, unit_doc.unit, pid, unit_doc.doc, t, t + dur * interval '1 minute', st,
              case unit_doc.doc when m_elif then (array['Plak kontrolü','Ortodonti kontrolü','Ölçü','Konsültasyon'])[1 + floor(random() * 4)::int]
                                when m_mert then (array['İmplant kontrolü','Çekim','İmplant cerrahisi','Dikiş alma','Muayene'])[1 + floor(random() * 5)::int]
                                when m_selin then (array['Kanal tedavisi','Kanal tedavisi 2. seans','Dolgu','Muayene'])[1 + floor(random() * 4)::int]
                                else titles[1 + floor(random() * array_length(titles, 1))::int] end,
              case when random() < 0.08 then 'Hasta 10 dk geç kalabileceğini bildirdi.' end,
              owner_u, least(t - interval '3 days', now() - interval '1 hour'), least(t, now()))
            returning id into appt;

            -- Reminder messages sent the day before (recent ones).
            if d between today - 14 and today + 1 and random() < 0.6 then
              insert into messages (clinic_id, patient_id, template_id, purpose, channel, to_phone, body, provider,
                status, related_id, sent_at, member_id, created_by, created_at, updated_at)
              select c, pid, mt.id, 'appointment_reminder', 'whatsapp', p.phone_e164,
                'Sayın ' || p.first_name || ' ' || p.last_name || ', ' || to_char(t at time zone tz, 'DD.MM.YYYY HH24:MI') ||
                ' tarihli randevunuzu hatırlatırız. Demo Klinik', 'manual', 'sent', appt,
                least(t - interval '1 day', now()), m_zeynep, owner_u, least(t - interval '1 day', now()), least(t - interval '1 day', now())
              from patients p, message_templates mt
              where p.id = pid and mt.clinic_id = c and mt.purpose = 'appointment_reminder' and p.phone_e164 is not null
                and t - interval '1 day' < now();
            end if;
          end if;
        end if;
        t := t + dur * interval '1 minute';
      end loop;
    end loop;
  end loop;

  -- Expenses (last 7 months) --------------------------------------------------------------
  for k in 0..6 loop
    d := (date_trunc('month', today) - (k || ' months')::interval)::date;
    insert into expenses (clinic_id, branch_id, category, description, amount, method, spent_on, created_by)
    select c, x.branch, x.cat, x.descr, x.amt * 100, x.meth, x.day, owner_u
    from (values
      (b1, 'rent', 'Merkez kira', 65000, 'transfer', d + 1),
      (b2, 'rent', 'Kadıköy kira', 35000, 'transfer', d + 1),
      (null::uuid, 'salary', 'Personel maaşları (asistan, sekreter, muhasebe)', 120000, 'transfer', d + 4),
      (null::uuid, 'tax', 'SGK primleri', 31000, 'transfer', d + 22),
      (b1, 'utilities', 'Elektrik', 6500 + floor(random() * 3000)::int, 'transfer', d + 12),
      (b1, 'utilities', 'Su + doğalgaz', 2500 + floor(random() * 2500)::int, 'transfer', d + 14),
      (b2, 'utilities', 'Elektrik', 3500 + floor(random() * 1500)::int, 'transfer', d + 12),
      (null::uuid, 'utilities', 'İnternet + telefon', 1850, 'card', d + 9),
      (null::uuid, 'marketing', 'Instagram reklamları', 8000 + floor(random() * 6000)::int, 'card', d + 3),
      (null::uuid, 'other', 'Muhasebe hizmeti', 7500, 'transfer', d + 6),
      (b1, 'lab', 'Diş laboratuvarı – zirkonyum/kron işleri', 18000 + floor(random() * 22000)::int, 'transfer', d + 15),
      (b1, 'lab', 'Diş laboratuvarı – şeffaf plak', 12000 + floor(random() * 10000)::int, 'transfer', d + 20),
      (b2, 'lab', 'Diş laboratuvarı', 6000 + floor(random() * 9000)::int, 'transfer', d + 18),
      (null::uuid, 'supplies', 'Sarf malzeme siparişi', 14000 + floor(random() * 12000)::int, 'card', d + 8),
      (null::uuid, 'other', 'Sterilizasyon cihazı bakımı', 3500, 'cash', d + 25)
    ) x(branch, cat, descr, amt, meth, day)
    where x.day <= today and (x.descr <> 'Sterilizasyon cihazı bakımı' or k % 3 = 0);
  end loop;

  -- Stock ------------------------------------------------------------------------------------
  for it in
    select * from (values
      ('Artikain %4 lokal anestezik', 'medicine', 'kartuş', 100, 3500, 'Dentsan Medikal', 400, 330),
      ('Nitril eldiven (M)', 'hygiene', 'kutu', 20, 18000, 'Medi Tedarik', 60, 52),
      ('Cerrahi maske', 'hygiene', 'kutu', 10, 12000, 'Medi Tedarik', 30, 18),
      ('Kompozit A2 şırınga', 'restorative', 'adet', 10, 65000, 'Dentsan Medikal', 30, 16),
      ('Bonding ajanı', 'restorative', 'şişe', 3, 180000, 'Dentsan Medikal', 8, 5),
      ('Cam iyonomer simanı', 'restorative', 'kutu', 2, 95000, 'Dentsan Medikal', 5, 2),
      ('K-tipi eğe seti', 'endodontic', 'kutu', 10, 30000, 'Endo Market', 30, 17),
      ('Gutta-perka kon', 'endodontic', 'kutu', 5, 45000, 'Endo Market', 12, 6),
      ('Sodyum hipoklorit %5', 'endodontic', 'şişe', 4, 15000, 'Endo Market', 10, 7),
      ('İmplant gövdesi 4.1 × 10 mm', 'implant', 'adet', 5, 900000, 'İmplant Tedarik A.Ş.', 15, 11),
      ('Kemik grefti 0,5 g', 'implant', 'adet', 3, 350000, 'İmplant Tedarik A.Ş.', 8, 6),
      ('Abutment', 'implant', 'adet', 4, 250000, 'İmplant Tedarik A.Ş.', 12, 7),
      ('A-silikon ölçü maddesi', 'prosthetic', 'kutu', 3, 220000, 'Dentsan Medikal', 8, 6),
      ('Geçici kron materyali', 'prosthetic', 'kutu', 2, 150000, 'Dentsan Medikal', 4, 1),
      ('Tükürük emici', 'hygiene', 'paket', 10, 9000, 'Medi Tedarik', 40, 26),
      ('Steril gazlı bez', 'consumable', 'paket', 20, 4000, 'Medi Tedarik', 80, 55),
      ('Beyazlatma jeli %40', 'consumable', 'adet', 4, 120000, 'Dentsan Medikal', 10, 7),
      ('Panoramik röntgen tüpü', 'equipment', 'adet', 0, null, null, 1, 0)
    ) v(name, category, unit, min_stock, unit_cost, supplier, bought, used)
  loop
    insert into inventory_items (clinic_id, name, category, unit, min_stock, unit_cost, supplier, created_at, updated_at)
    values (c, it.name, it.category, it.unit, it.min_stock, it.unit_cost, it.supplier, now() - interval '150 days', now() - interval '150 days')
    returning id into item;
    -- Two purchases (the second one recorded as an expense) and monthly use.
    insert into inventory_movements (clinic_id, item_id, branch_id, kind, quantity, unit_cost, note, member_id, created_by, created_at)
    values (c, item, b1, 'in', ceil(it.bought * 0.6), it.unit_cost, 'Açılış stoğu', owner_m, owner_u, now() - interval '150 days');
    if it.unit_cost is not null then
      insert into expenses (clinic_id, branch_id, category, description, amount, method, spent_on, created_by)
      values (c, b1, 'supplies', it.name || ' × ' || (it.bought - ceil(it.bought * 0.6)) || ' ' || it.unit,
        it.unit_cost * (it.bought - ceil(it.bought * 0.6)), 'card', today - 40, owner_u)
      returning id into exp_id;
      insert into inventory_movements (clinic_id, item_id, branch_id, kind, quantity, unit_cost, expense_id, note, member_id, created_by, created_at)
      values (c, item, b1, 'in', it.bought - ceil(it.bought * 0.6), it.unit_cost, exp_id, null, m_zeynep, owner_u,
        (today - 40 + time '11:00') at time zone tz);
    end if;
    for k in 1..4 loop
      if (it.used * k / 4) - (it.used * (k - 1) / 4) > 0 then
        insert into inventory_movements (clinic_id, item_id, branch_id, kind, quantity, note, member_id, created_by, created_at)
        values (c, item, b1, 'out', -((it.used * k / 4) - (it.used * (k - 1) / 4)), 'Aylık kullanım', m_zeynep, owner_u,
          now() - (130 - k * 30) * interval '1 day');
      end if;
    end loop;
  end loop;
  insert into treatment_materials (clinic_id, catalog_id, item_id, quantity)
  select c, tc.id, ii.id, v.q
  from (values ('Kompozit dolgu', 'Kompozit A2 şırınga', 0.2), ('Kompozit dolgu', 'Bonding ajanı', 0.05),
               ('Kanal tedavisi (tek kanal)', 'K-tipi eğe seti', 1), ('Kanal tedavisi (tek kanal)', 'Gutta-perka kon', 0.2),
               ('Kanal tedavisi (üç kanal)', 'K-tipi eğe seti', 1), ('Kanal tedavisi (üç kanal)', 'Gutta-perka kon', 0.4),
               ('İmplant', 'İmplant gövdesi 4.1 × 10 mm', 1), ('İmplant üstü kron', 'Abutment', 1),
               ('Kemik grefti', 'Kemik grefti 0,5 g', 1), ('Diş çekimi', 'Artikain %4 lokal anestezik', 1),
               ('Ofis tipi beyazlatma', 'Beyazlatma jeli %40', 1)) v(cat, item, q)
  join treatment_catalog tc on tc.clinic_id = c and tc.name = v.cat
  join inventory_items ii on ii.clinic_id = c and ii.name = v.item;

  -- Payment reminders sent to a few debtors ---------------------------------------------------
  insert into messages (clinic_id, patient_id, template_id, purpose, channel, to_phone, body, provider, status,
    sent_at, member_id, created_by, created_at, updated_at)
  select c, p.id, mt.id, 'payment_reminder', 'whatsapp', p.phone_e164,
    'Sayın ' || p.first_name || ' ' || p.last_name || ', kliniğimizde ödenmemiş bakiyeniz bulunmaktadır. Bilgi için bizi arayabilirsiniz. Demo Klinik',
    'manual', 'sent', now() - interval '3 days', m_burak, owner_u, now() - interval '3 days', now() - interval '3 days'
  from patients p join message_templates mt on mt.clinic_id = c and mt.purpose = 'payment_reminder'
  where p.clinic_id = c and p.id in (
    select tp.patient_id from treatment_plan_items i join treatment_plans tp on tp.id = i.plan_id
    where i.clinic_id = c and i.status = 'done'
    group by tp.patient_id
    having sum(i.price - i.discount) > coalesce((select sum(amount) from payments py
      where py.patient_id = tp.patient_id and py.cancelled_at is null), 0)
    limit 12);

  raise notice 'Demo veri yüklendi: % hasta, % randevu, % ödeme, % gider.',
    (select count(*) from patients where clinic_id = c),
    (select count(*) from appointments where clinic_id = c),
    (select count(*) from payments where clinic_id = c),
    (select count(*) from expenses where clinic_id = c);
end $$;

commit;
