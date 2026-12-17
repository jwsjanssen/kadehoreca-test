-- LET OP: supabase/technische-dienst.sql (uitvoeren na dit bestand) vervangt voorraad_scope, voorraad_logvan, voorraad_mag,
-- voorraad_lezen, voorraad_schrijven, voorraad_bijwerken, voorraad_foto en voorraad_admin_opslaan. Voer hem na dit bestand opnieuw uit.
-- Drankvoorraad FLOATS & ALTSTADT: databasestructuur (Supabase-project CHECKLIJST).
-- Alles heeft het voorvoegsel voorraad_ en staat los van de tabellen van de checklijst-app.
-- Eén tabel met documenten: 'catalog/<locatie>' (productlijst) en 'counts/<locatie>_<jaar>-W<week>' (telling),
-- en voor de temperatuurregistratie 'temp/<plek>' (apparaten) en 'templog/<plek>_<jaar>-<maand>' (metingen).
-- en voor de checklijsten 'check/<plek>' (lijsten en taken) en 'checklog/<plek>_<periode>' (wat is afgetekend).
-- en voor de HACCP-registraties 'haccp/<plek>' (instellingen en normen) en 'haccplog/<plek>_<jaar>-<maand>' (registraties).
-- en voor het parkeren 'park/<plek>' (plekken) en 'parklog/<plek>_<jaar>-<maand>' (verhuringen) en 'parklog/<plek>_kb-<jaar>' (kamerborg).
-- en voor de inkoop uit facturen 'inkoop/<locatie>' (wat geen voorraad is) en 'inkooplog/<locatie>_<jaar>-W<week>' (factuurregels).
-- en voor het logboek 'logboek/<plek>' en 'logboek/<plek>_<jaar>-<maand>', met foto's in 'logfoto/<plek>_<notitie>-<nr>'.
-- en voor de kamercontrole en kamerborg 'kamer/<plek>', 'kamer/<plek>_kc-<jaar>-<maand>' en 'kamer/<plek>_kb-<jaar>'.
-- en voor de verkoop uit de kassa 'verkoop/<plek>' (koppelingen kassaknop -> product) en 'verkoop/<plek>_<van>-<tot>' (een kassarapport).
-- Uitvoeren in de SQL Editor. Opnieuw uitvoeren kan zonder schade.

create table if not exists public.voorraad_docs (
  path       text primary key
             check (path ~ '^(catalog|counts|temp|templog|check|checklog|haccp|haccplog|park|parklog|inkoop|inkooplog|logboek|logfoto|kamer|verkoop|derving)/[A-Za-z0-9_.-]{1,80}$'),
  data       jsonb not null default '{}'::jsonb
             check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 400000),
  updated_at timestamptz not null default now()
);

-- Vangnet: hooguit één kopie per document per uur van de vorige inhoud.
-- Niet leesbaar via de website; terugzetten kan via het Supabase-dashboard.
create table if not exists public.voorraad_docs_history (
  id       bigint generated always as identity primary key,
  path     text not null,
  data     jsonb not null,
  saved_at timestamptz not null default now()
);
-- Bestaande database: de padcontrole verruimen voor de temperatuurdocumenten.
alter table public.voorraad_docs drop constraint if exists voorraad_docs_path_check;
alter table public.voorraad_docs add constraint voorraad_docs_path_check
  check (path ~ '^(catalog|counts|temp|templog|check|checklog|haccp|haccplog|park|parklog|inkoop|inkooplog|logboek|logfoto|kamer|verkoop|derving)/[A-Za-z0-9_.-]{1,80}$');

create index if not exists voorraad_docs_history_path_idx on public.voorraad_docs_history (path, saved_at desc);

create or replace function public.voorraad_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- het logboek wordt in dezelfde transactie bijgeschreven als de wijziging zelf; met een eigen, later tijdstip
  -- ziet ook degene die de wijziging deed het bij de volgende verversing
  new.updated_at := case when new.path like 'parklog/log\_%' then clock_timestamp() else now() end;
  if tg_op = 'UPDATE' and old.data is distinct from new.data and new.path not like 'parklog/log\_%' then
    if not exists (select 1 from public.voorraad_docs_history h
                   where h.path = old.path and h.saved_at > now() - interval '1 hour') then
      insert into public.voorraad_docs_history (path, data) values (old.path, old.data);
    end if;
  end if;
  return new;
end $$;

create or replace trigger voorraad_before_write before insert or update on public.voorraad_docs
  for each row execute function public.voorraad_before_write();

-- Samenvoegen van een wijziging met het bestaande document, veld voor veld (ook genest),
-- zodat twee mensen die tegelijk tellen elkaars invoer niet overschrijven.
create or replace function public.voorraad_deep_merge(a jsonb, b jsonb) returns jsonb
language sql immutable as $$
  select case
    when jsonb_typeof(a) = 'object' and jsonb_typeof(b) = 'object' then (
      select coalesce(jsonb_object_agg(k,
               case when a ? k and b ? k then public.voorraad_deep_merge(a -> k, b -> k)
                    when b ? k then b -> k
                    else a -> k end), '{}'::jsonb)
      from (select jsonb_object_keys(a) as k union select jsonb_object_keys(b)) keys)
    else b
  end
$$;

alter table public.voorraad_docs enable row level security;
alter table public.voorraad_docs_history enable row level security;

-- Toegang met een code per plek. Bij het inloggen kiest iemand eerst de locatie en de afdeling (de plek,
-- bv. 'floats-keuken') of 'management', en voert dan de code van die plek in.
-- De website praat alleen via onderstaande functies met de database:
-- eerst voorraad_login(code, plek) -> sessiesleutel, daarna lezen en schrijven met die sleutel.
-- Een sessie van een afdeling kan alleen bij de documenten van die afdeling (zie voorraad_mag);
-- management kan overal bij. De codes zelf staan nergens leesbaar: alleen een hash in voorraad_codes.
-- Code instellen of wijzigen (in de SQL Editor):  select public.voorraad_code_instellen('floats-keuken', '....');
-- Daarna moet die plek opnieuw inloggen.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.voorraad_toegang (
  id         int primary key default 1 check (id = 1),
  code_hash  text not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.voorraad_sessies (
  token_hash text primary key,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create table if not exists public.voorraad_pogingen (
  id bigint generated always as identity primary key,
  ip text not null,
  at timestamptz not null default now()
);
create index if not exists voorraad_pogingen_at_idx on public.voorraad_pogingen (at);
create table if not exists public.voorraad_codes (
  plek       text primary key check (plek ~ '^[a-z0-9-]{2,40}$'),
  code_hash  text not null,
  updated_at timestamptz not null default now()
);
alter table public.voorraad_sessies add column if not exists plek text;

alter table public.voorraad_toegang  enable row level security;
alter table public.voorraad_sessies  enable row level security;
alter table public.voorraad_pogingen enable row level security;
alter table public.voorraad_codes    enable row level security;
revoke all on public.voorraad_toegang, public.voorraad_sessies, public.voorraad_pogingen, public.voorraad_codes from public, anon, authenticated;

drop function if exists public.voorraad_code_instellen(text);
create or replace function public.voorraad_code_instellen(p_plek text, p_code text) returns void
language plpgsql set search_path = public, extensions as $$
begin
  if p_plek is null or p_plek !~ '^[a-z0-9-]{2,40}$' then
    raise exception 'ongeldige plek';
  end if;
  if p_code is null or length(p_code) < 4 or length(p_code) > 64 then
    raise exception 'de code moet 4 tot 64 tekens hebben';
  end if;
  insert into public.voorraad_codes (plek, code_hash) values (p_plek, crypt(p_code, gen_salt('bf', 10)))
  on conflict (plek) do update set code_hash = excluded.code_hash, updated_at = now();
  delete from public.voorraad_sessies where plek = p_plek or plek is null;
  delete from public.voorraad_pogingen;
end $$;

-- Zelfde, maar met een kant-en-klare bcrypt-hash, zodat de code zelf niet in de SQL Editor hoeft te staan.
create or replace function public.voorraad_codehash_instellen(p_plek text, p_hash text) returns void
language plpgsql set search_path = public, extensions as $$
begin
  if p_plek is null or p_plek !~ '^[a-z0-9-]{2,40}$' then
    raise exception 'ongeldige plek';
  end if;
  if p_hash is null or p_hash !~ '^\$2a\$[0-9]{2}\$[./A-Za-z0-9]{53}$' then
    raise exception 'geef een bcrypt-hash die begint met $2a$';
  end if;
  insert into public.voorraad_codes (plek, code_hash) values (p_plek, p_hash)
  on conflict (plek) do update set code_hash = excluded.code_hash, updated_at = now();
  delete from public.voorraad_sessies where plek = p_plek or plek is null;
  delete from public.voorraad_pogingen;
end $$;

-- Inloggen. Rem op raden: hooguit 6 foute pogingen per kwartier per adres en 40 per uur in totaal.
drop function if exists public.voorraad_login(text);
create or replace function public.voorraad_login(p_code text, p_plek text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_ip text; v_hash text; v_token text; n_ip int; n_all int;
begin
  perform pg_advisory_xact_lock(hashtext('voorraad_login'));
  begin
    v_ip := nullif(trim(split_part(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ''), ',', 1)), '');
  exception when others then v_ip := null;
  end;
  v_ip := left(coalesce(v_ip, 'onbekend'), 60);

  delete from public.voorraad_pogingen where at < now() - interval '1 day';
  select count(*) into n_ip  from public.voorraad_pogingen where ip = v_ip and at > now() - interval '15 minutes';
  select count(*) into n_all from public.voorraad_pogingen where at > now() - interval '1 hour';
  if n_ip >= 6 or n_all >= 40 then
    return jsonb_build_object('ok', false, 'reason', 'locked');
  end if;

  select code_hash into v_hash from public.voorraad_codes where plek = p_plek;
  if v_hash is null or p_code is null or length(p_code) > 64 or crypt(p_code, v_hash) <> v_hash then
    insert into public.voorraad_pogingen (ip) values (v_ip);
    return jsonb_build_object('ok', false, 'reason', 'wrong');
  end if;

  v_token := encode(gen_random_bytes(32), 'hex');
  delete from public.voorraad_sessies where expires_at < now();
  insert into public.voorraad_sessies (token_hash, expires_at, plek)
  values (encode(digest(v_token, 'sha256'), 'hex'), now() + interval '180 days', p_plek);
  return jsonb_build_object('ok', true, 'token', v_token, 'plek', p_plek);
end $$;

-- Bij welke plek hoort deze sessie (leeg = geen geldige sessie).
create or replace function public.voorraad_sessie_plek(p_token text) returns text
language sql stable security definer set search_path = public, extensions as $$
  select s.plek from public.voorraad_sessies s
  where p_token is not null and length(p_token) = 64
    and s.token_hash = encode(digest(p_token, 'sha256'), 'hex') and s.expires_at > now() and s.plek is not null;
$$;
create or replace function public.voorraad_sessie_ok(p_token text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select public.voorraad_sessie_plek(p_token) is not null;
$$;

-- Wat mag een plek lezen en schrijven? Management alles. Een afdeling alleen haar eigen documenten:
-- de productlijst van haar locatie, haar eigen tellingen (bar: <locatie>_<week>, anders <plek>_<week>)
-- en de documenten die met haar plek beginnen (temperaturen, checklijsten, HACCP, parkeren).
-- De inkoop uit facturen is alleen voor management.
create or replace function public.voorraad_mag(p_plek text, p_path text) returns boolean
language sql immutable as $$
  select case
    when p_plek is null then false
    when p_plek = 'management' then true
    else (
      select case
        when x.k = 'catalog' then x.id = x.loc
        when x.k = 'counts' then x.id like (case when x.dept = 'bar' then x.loc else p_plek end) || '\_%'
        when x.k in ('inkoop', 'inkooplog') then false
        else x.id = p_plek or x.id like p_plek || '\_%'
      end
      from (select split_part(p_path, '/', 1) as k, split_part(p_path, '/', 2) as id,
                   split_part(p_plek, '-', 1) as loc, split_part(p_plek, '-', 2) as dept) x)
  end
$$;

-- p_prefixes: alleen documenten van die soorten, bv. '{temp,templog}'. Leeg = alles.
drop function if exists public.voorraad_lezen(text, timestamptz);
create or replace function public.voorraad_lezen(p_token text, p_since timestamptz default null, p_prefixes text[] default null)
returns table (path text, data jsonb, updated_at timestamptz)
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_plek text := public.voorraad_sessie_plek(p_token);
begin
  if v_plek is null then
    raise exception 'geen toegang' using errcode = '28000';
  end if;
  return query
    select d.path, d.data, d.updated_at from public.voorraad_docs d
    where (p_since is null or d.updated_at > p_since)
      and public.voorraad_mag(v_plek, d.path)
      and (p_prefixes is null or split_part(d.path, '/', 1) = any (p_prefixes))
      -- foto's bij het logboek komen nooit mee met het gewone lezen, alleen los via voorraad_foto
      and split_part(d.path, '/', 1) <> 'logfoto';
end $$;

create or replace function public.voorraad_schrijven(p_token text, p_path text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r jsonb; v_plek text := public.voorraad_sessie_plek(p_token);
begin
  if v_plek is null then
    raise exception 'geen toegang' using errcode = '28000';
  end if;
  if not public.voorraad_mag(v_plek, p_path) then
    raise exception 'niet toegestaan voor deze afdeling' using errcode = '42501';
  end if;
  perform set_config('kade.plek', v_plek, true);
  insert into public.voorraad_docs as d (path, data) values (p_path, p_data)
  on conflict (path) do update set data = excluded.data
  returning jsonb_build_object('data', d.data, 'updated_at', d.updated_at) into r;
  return r;
end $$;

create or replace function public.voorraad_bijwerken(p_token text, p_path text, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r jsonb; v_plek text := public.voorraad_sessie_plek(p_token);
begin
  if v_plek is null then
    raise exception 'geen toegang' using errcode = '28000';
  end if;
  if not public.voorraad_mag(v_plek, p_path) then
    raise exception 'niet toegestaan voor deze afdeling' using errcode = '42501';
  end if;
  perform set_config('kade.plek', v_plek, true);
  update public.voorraad_docs d
     set data = public.voorraad_deep_merge(d.data, p_patch)
   where d.path = p_path
   returning jsonb_build_object('data', d.data, 'updated_at', d.updated_at) into r;
  if r is null then
    raise exception 'document % bestaat niet', p_path using errcode = 'P0002';
  end if;
  return r;
end $$;

-- Actie log van parkeren (in de site: tabblad Actie log, alleen management). Bij elke wijziging in 'park/<plek>' en 'parklog/<plek>_...' legt de database zelf vast
-- wat er veranderde (alleen de gewijzigde velden), wanneer, en via welke inlog. Het logboek staat in
-- 'parklog/log_<plek>_<JJJJ-MM>': door voorraad_mag kan alleen management het lezen; een afdeling kan het niet
-- lezen en niet wijzigen. Een fout in het logboek houdt het opslaan nooit tegen.
--   e.<id> = {t, via, doc, s:'b'|'k'|'spots', id, nieuw, was:{...}, nu:{...}, snap:{...}}
create or replace function public.voorraad_parklog() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_kind text := split_part(new.path, '/', 1);
  v_doc  text := split_part(new.path, '/', 2);
  v_plek text := split_part(split_part(new.path, '/', 2), '_', 1);
  v_via  text := coalesce(nullif(current_setting('kade.plek', true), ''), 'database');
  v_was0 jsonb := case when tg_op = 'UPDATE' then old.data else '{}'::jsonb end;
  v_sec text; v_key text; v_old jsonb; v_new jsonb; v_was jsonb; v_nu jsonb; v_src jsonb;
  v_e jsonb := '{}'::jsonb; v_n int := 0; v_path text; v_i int;
  v_t  text := to_char(clock_timestamp() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_id text := to_char(clock_timestamp() at time zone 'utc', 'YYYYMMDDHH24MISSUS');
begin
  if v_kind not in ('park', 'parklog') or v_doc like 'log\_%' then return null; end if;
  foreach v_sec in array (case when v_kind = 'park' then array['spots'] else array['b', 'k'] end) loop
    for v_key in
      select x.k from (
        select jsonb_object_keys(case when jsonb_typeof(new.data -> v_sec) = 'object' then new.data -> v_sec else '{}'::jsonb end) as k
        union
        select jsonb_object_keys(case when jsonb_typeof(v_was0 -> v_sec) = 'object' then v_was0 -> v_sec else '{}'::jsonb end)) x
    loop
      v_old := nullif(v_was0 -> v_sec -> v_key, 'null'::jsonb);
      v_new := nullif(new.data -> v_sec -> v_key, 'null'::jsonb);
      if v_old is not distinct from v_new then continue; end if;
      if jsonb_typeof(v_old) = 'object' and jsonb_typeof(v_new) = 'object' then
        select coalesce(jsonb_object_agg(q.f, v_old -> q.f) filter (where nullif(v_old -> q.f, 'null'::jsonb) is not null), '{}'::jsonb),
               coalesce(jsonb_object_agg(q.f, coalesce(v_new -> q.f, 'null'::jsonb)), '{}'::jsonb)
          into v_was, v_nu
          from (select jsonb_object_keys(v_old) as f union select jsonb_object_keys(v_new)) q
         where nullif(v_old -> q.f, 'null'::jsonb) is distinct from nullif(v_new -> q.f, 'null'::jsonb);
        -- alleen de naam of het tijdstip van de bewerker is anders: er is inhoudelijk niets gewijzigd
        if (v_nu - 'editAt' - 'editBy') = '{}'::jsonb then continue; end if;
      else
        v_was := v_old; v_nu := v_new;
      end if;
      v_src := coalesce(v_new, v_old);
      v_n := v_n + 1;
      v_e := v_e || jsonb_build_object(v_id || lpad(v_n::text, 3, '0'),
        jsonb_build_object('t', v_t, 'via', v_via, 'doc', v_doc, 's', v_sec, 'id', v_key, 'nieuw', v_old is null, 'was', v_was, 'nu', v_nu,
          'snap', case when jsonb_typeof(v_src) = 'object' then
                    (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(v_src) e
                      where e.key in ('name', 'spot', 'from', 'to', 'kind', 'nr', 'garage', 'by', 'editBy', 'goneBy', 'ok', 'missing'))
                  else '{}'::jsonb end));
    end loop;
  end loop;
  if v_n = 0 then return null; end if;
  -- per maand een document; raakt het vol, dan gaat het verder in een volgend document
  for v_i in 0..40 loop
    v_path := 'parklog/log_' || v_plek || '_' || to_char(now() at time zone 'Europe/Amsterdam', 'YYYY-MM') || case when v_i > 0 then '-' || v_i else '' end;
    exit when not exists (select 1 from public.voorraad_docs d where d.path = v_path and octet_length(d.data::text) > 250000);
  end loop;
  insert into public.voorraad_docs as d (path, data) values (v_path, jsonb_build_object('page', v_plek, 'e', v_e))
  on conflict (path) do update set data = jsonb_set(d.data, '{e}', coalesce(d.data -> 'e', '{}'::jsonb) || v_e);
  return null;
exception when others then
  return null;
end $$;

create or replace trigger voorraad_parklog after insert or update on public.voorraad_docs
  for each row when (new.path like 'park%') execute function public.voorraad_parklog();

revoke execute on function public.voorraad_code_instellen(text, text) from public, anon, authenticated;
revoke execute on function public.voorraad_codehash_instellen(text, text) from public, anon, authenticated;
revoke execute on function public.voorraad_sessie_ok(text) from public, anon, authenticated;
revoke execute on function public.voorraad_sessie_plek(text) from public, anon, authenticated;
revoke execute on function public.voorraad_mag(text, text) from public, anon, authenticated;
revoke execute on function public.voorraad_login(text, text) from public;
revoke execute on function public.voorraad_lezen(text, timestamptz, text[]) from public;
revoke execute on function public.voorraad_schrijven(text, text, jsonb) from public;
revoke execute on function public.voorraad_bijwerken(text, text, jsonb) from public;
grant execute on function public.voorraad_login(text, text) to anon, authenticated;
grant execute on function public.voorraad_lezen(text, timestamptz, text[]) to anon, authenticated;
grant execute on function public.voorraad_schrijven(text, text, jsonb) to anon, authenticated;
grant execute on function public.voorraad_bijwerken(text, text, jsonb) to anon, authenticated;

-- Inkoop uit facturen. De dagelijkse ronde (op de computer van de eigenaar) leest de facturen uit de mail
-- en levert de regels hier aan met een eigen sleutel. Die sleutel mag alleen: nieuwe facturen toevoegen aan
-- 'inkooplog/...' en opvragen welke producten en facturen al bekend zijn. Niets wijzigen, niets anders lezen.
-- Alleen de hash van de sleutel staat in de database. Instellen (in de SQL Editor):
--   select public.voorraad_inkoopsleutel_instellen('<sha256 van de sleutel, 64 tekens>');
create table if not exists public.voorraad_inkoopsleutel (
  id         int primary key default 1 check (id = 1),
  key_hash   text not null,
  updated_at timestamptz not null default now()
);
alter table public.voorraad_inkoopsleutel enable row level security;
revoke all on public.voorraad_inkoopsleutel from public, anon, authenticated;

create or replace function public.voorraad_inkoopsleutel_instellen(p_hash text) returns void
language plpgsql set search_path = public, extensions as $$
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'geef de sha256-hash van de sleutel (64 tekens, kleine letters en cijfers)';
  end if;
  insert into public.voorraad_inkoopsleutel (id, key_hash) values (1, p_hash)
  on conflict (id) do update set key_hash = excluded.key_hash, updated_at = now();
end $$;

create or replace function public.voorraad_inkoop_ok(p_sleutel text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select p_sleutel is not null and length(p_sleutel) between 40 and 128 and exists (
    select 1 from public.voorraad_inkoopsleutel k
    where k.id = 1 and k.key_hash = encode(digest(p_sleutel, 'sha256'), 'hex'));
$$;

-- Eén factuur toevoegen. Bestaat het factuurnummer al (in welke week of locatie ook), dan gebeurt er niets.
create or replace function public.voorraad_inkoop_aanleveren(p_sleutel text, p_path text, p_fid text, p_doc jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.voorraad_inkoop_ok(p_sleutel) then
    raise exception 'geen toegang' using errcode = '28000';
  end if;
  if p_path !~ '^inkooplog/(floats|altstadt|onbekend)_[0-9]{4}-W[0-9]{2}$' then
    raise exception 'ongeldig pad %', p_path;
  end if;
  if p_fid is null or p_fid !~ '^[a-z0-9_-]{3,90}$' or jsonb_typeof(p_doc) <> 'object' or octet_length(p_doc::text) > 150000 then
    raise exception 'ongeldige factuur';
  end if;
  if exists (select 1 from public.voorraad_docs d where d.path like 'inkooplog/%' and d.data -> 'f' ? p_fid) then
    return jsonb_build_object('status', 'bestaat');
  end if;
  insert into public.voorraad_docs as d (path, data)
  values (p_path, jsonb_build_object('f', jsonb_build_object(p_fid, p_doc)))
  on conflict (path) do update
    set data = public.voorraad_deep_merge(d.data, jsonb_build_object('f', jsonb_build_object(p_fid, p_doc)));
  return jsonb_build_object('status', 'toegevoegd');
end $$;

-- Wat is al bekend: per locatie de producten (naam, leverancier, artikelnummer, koppelingen), wat is
-- gemarkeerd als geen voorraad, en de nummers van de facturen die al zijn aangeleverd.
create or replace function public.voorraad_inkoop_bekend(p_sleutel text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare r jsonb;
begin
  if not public.voorraad_inkoop_ok(p_sleutel) then
    raise exception 'geen toegang' using errcode = '28000';
  end if;
  select jsonb_build_object(
    'producten', coalesce((select jsonb_object_agg(split_part(d.path, '/', 2),
        (select coalesce(jsonb_object_agg(e.key, jsonb_build_object('n', e.value -> 'name', 's', e.value -> 'sup', 'a', e.value -> 'art', 'r', e.value -> 'refs')), '{}'::jsonb)
           from jsonb_each(case when jsonb_typeof(d.data -> 'items') = 'object' then d.data -> 'items' else '{}'::jsonb end) e))
      from public.voorraad_docs d where d.path like 'catalog/%'), '{}'::jsonb),
    'geenvoorraad', coalesce((select jsonb_object_agg(split_part(d.path, '/', 2), coalesce(d.data -> 'skip', '{}'::jsonb))
      from public.voorraad_docs d where d.path like 'inkoop/%'), '{}'::jsonb),
    'facturen', coalesce((select jsonb_agg(k) from public.voorraad_docs d,
        lateral jsonb_object_keys(case when jsonb_typeof(d.data -> 'f') = 'object' then d.data -> 'f' else '{}'::jsonb end) k
      where d.path like 'inkooplog/%'), '[]'::jsonb)
  ) into r;
  return r;
end $$;

revoke execute on function public.voorraad_inkoopsleutel_instellen(text) from public, anon, authenticated;
revoke execute on function public.voorraad_inkoop_ok(text) from public, anon, authenticated;
revoke execute on function public.voorraad_inkoop_aanleveren(text, text, text, jsonb) from public;
revoke execute on function public.voorraad_inkoop_bekend(text) from public;
grant execute on function public.voorraad_inkoop_aanleveren(text, text, text, jsonb) to anon, authenticated;
grant execute on function public.voorraad_inkoop_bekend(text) to anon, authenticated;

-- Rechtstreekse toegang tot de tabel dicht: alles loopt via de functies met sessiesleutel.
drop policy if exists "voorraad lezen" on public.voorraad_docs;
drop policy if exists "voorraad toevoegen" on public.voorraad_docs;
drop policy if exists "voorraad wijzigen" on public.voorraad_docs;
revoke all on public.voorraad_docs, public.voorraad_docs_history from public, anon, authenticated;
drop function if exists public.voorraad_doc_update(text, jsonb);
do $$
begin
  if exists (select 1 from pg_publication_tables
             where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'voorraad_docs') then
    alter publication supabase_realtime drop table public.voorraad_docs;
  end if;
end $$;
