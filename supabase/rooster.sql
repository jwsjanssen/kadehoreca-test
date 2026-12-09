-- Rooster en klokken (december 2026). Uitvoeren na medewerkers.sql en stage.sql.
-- Voor de testomgeving: python3 supabase/maak-test-sql.py --bestand rooster.sql
-- Opnieuw uitvoeren kan zonder schade.
--
-- Rooster:  diensten per afdeling (plek) en dag. Management van een onderdeel roostert de afdelingen eronder,
--           Admin alles. Een medewerker ziet de gepubliceerde diensten van de eigen afdeling(en).
-- Klokken:  alleen op een vaste tablet per locatie (FLOATS, ALTSTADT). Admin koppelt de tablet één keer; die krijgt
--           een eigen sleutel (alleen de hash staat hier). Een medewerker klokt op die tablet met de eigen code.
-- Uren:     management ziet gepland tegenover geklokt, corrigeert (met reden) en keurt goed; een medewerker ziet
--           alleen de eigen uren. Alles via de functies voorraad_rooster_*, voorraad_klok_* en voorraad_uren_*.

create table if not exists public.voorraad_diensten (
  id           uuid primary key default gen_random_uuid(),
  plek         text not null check (plek ~ '^[a-z0-9-]{2,40}$'),
  datum        date not null,
  begin_t      time not null,
  eind_t       time not null,
  pauze        int  not null default 0 check (pauze between 0 and 240),
  medewerker   uuid,
  naam         text check (naam is null or length(naam) between 1 and 60),
  notitie      text check (notitie is null or length(notitie) <= 300),
  gepubliceerd boolean not null default false,
  door         text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists voorraad_diensten_dag_idx on public.voorraad_diensten (datum, plek);
create index if not exists voorraad_diensten_mw_idx on public.voorraad_diensten (medewerker, datum);

create table if not exists public.voorraad_klokapparaten (
  id         uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  loc        text not null check (loc in ('floats', 'altstadt')),
  naam       text not null check (length(naam) between 1 and 60),
  actief     boolean not null default true,
  created_at timestamptz not null default now(),
  laatst     timestamptz
);

create table if not exists public.voorraad_klok (
  id          uuid primary key default gen_random_uuid(),
  medewerker  uuid not null,
  loc         text not null check (loc in ('floats', 'altstadt')),
  plek        text,
  dienst      uuid,
  in_at       timestamptz not null,
  uit_at      timestamptz,
  pauze       int check (pauze is null or pauze between 0 and 240),
  apparaat    uuid,
  correcties  jsonb not null default '[]'::jsonb,
  goed_door   text,
  goed_at     timestamptz,
  weg         boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists voorraad_klok_mw_idx on public.voorraad_klok (medewerker, in_at);
create index if not exists voorraad_klok_in_idx on public.voorraad_klok (in_at);

alter table public.voorraad_diensten enable row level security;
alter table public.voorraad_klokapparaten enable row level security;
alter table public.voorraad_klok enable row level security;
revoke all on public.voorraad_diensten, public.voorraad_klokapparaten, public.voorraad_klok from public, anon, authenticated;

-- alle afdelingen waarvoor geroosterd wordt (zonder management)
create or replace function public.voorraad_rooster_alle() returns text[]
language sql immutable as $$
  select array['floats-receptie','floats-housekeeping','floats-stage','floats-technisch','floats-keuken','floats-bar','altstadt-keuken','altstadt-bar']
$$;
create or replace function public.voorraad_rooster_loc(p_plek text) returns text
language sql immutable as $$ select case when p_plek like '%altstadt%' then 'altstadt' else 'floats' end $$;

-- wie is er ingelogd, welke afdelingen mag die zien en welke roosteren
create or replace function public.voorraad_rooster_ik(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare s record; v_eigen text[]; v_beheer text[] := '{}'; v_zie text[];
begin
  select x.plek, x.medewerker, x.naam into s from public.voorraad_sessies x
  where p_token is not null and length(p_token) = 64
    and x.token_hash = encode(digest(p_token, 'sha256'), 'hex') and x.expires_at > now() and x.plek is not null;
  if not found then return null; end if;
  select coalesce(array_agg(p), '{}') into v_eigen from (
    select unnest(m.plekken) p from public.voorraad_medewerkers m where m.id = s.medewerker and m.actief) q
  where p = any (public.voorraad_rooster_alle());
  if s.plek = 'management' then v_beheer := public.voorraad_rooster_alle();
  elsif s.plek like 'mgmt-%' then v_beheer := coalesce(public.voorraad_scope(s.plek), '{}');
  end if;
  select coalesce(array_agg(distinct p), '{}') into v_zie from unnest(v_beheer || v_eigen
    || case when s.plek = any (public.voorraad_rooster_alle()) then array[s.plek] else '{}'::text[] end) p;
  return jsonb_build_object('plek', s.plek, 'id', s.medewerker, 'naam', s.naam, 'admin', s.plek = 'management',
    'beheer', to_jsonb(v_beheer), 'zie', to_jsonb(v_zie));
end $$;

-- ---------- rooster ----------
-- diensten van p_van t/m p_tot in de afdelingen die je mag zien (medewerkers: alleen gepubliceerd),
-- en de medewerkers van die afdelingen (namen, voor het rooster en de keuzelijst)
create or replace function public.voorraad_rooster_lezen(p_token text, p_van date, p_tot date) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare v jsonb := public.voorraad_rooster_ik(p_token); v_zie text[]; v_beheer text[];
begin
  if v is null then raise exception 'geen toegang' using errcode = '28000'; end if;
  if p_tot < p_van or p_tot - p_van > 62 then raise exception 'periode' using errcode = '22023'; end if;
  select coalesce(array_agg(x), '{}') into v_zie from jsonb_array_elements_text(v -> 'zie') x;
  select coalesce(array_agg(x), '{}') into v_beheer from jsonb_array_elements_text(v -> 'beheer') x;
  return jsonb_build_object('ik', v,
    'diensten', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'plek', d.plek, 'datum', d.datum,
        'begin', to_char(d.begin_t, 'HH24:MI'), 'eind', to_char(d.eind_t, 'HH24:MI'), 'pauze', d.pauze,
        'mw', d.medewerker, 'naam', coalesce(m.naam, d.naam), 'vrij', d.medewerker is null, 'notitie', d.notitie,
        'pub', d.gepubliceerd) order by d.datum, d.begin_t, coalesce(m.naam, d.naam))
      from public.voorraad_diensten d left join public.voorraad_medewerkers m on m.id = d.medewerker
      where d.datum between p_van and p_tot and d.plek = any (v_zie)
        and (d.gepubliceerd or d.plek = any (v_beheer))), '[]'::jsonb),
    'medewerkers', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'naam', m.naam,
        'plekken', to_jsonb(array(select p from unnest(m.plekken) p where p = any (public.voorraad_rooster_alle())))) order by lower(m.naam))
      from public.voorraad_medewerkers m
      where m.actief and (m.plekken && v_zie or (cardinality(v_beheer) > 0 and m.plekken && v_beheer))), '[]'::jsonb));
end $$;

-- dienst toevoegen (p_id null) of wijzigen; alleen in een afdeling die je roostert. Na een wijziging is de dienst
-- weer niet gepubliceerd, tenzij p_pub.
create or replace function public.voorraad_rooster_opslaan(p_token text, p_id uuid, p_plek text, p_datum date,
  p_begin text, p_eind text, p_pauze int, p_mw uuid, p_naam text, p_notitie text, p_pub boolean default false) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb := public.voorraad_rooster_ik(p_token); v_id uuid := p_id; v_oud text;
begin
  if v is null then raise exception 'geen toegang' using errcode = '28000'; end if;
  if not (v -> 'beheer') ? p_plek then return jsonb_build_object('ok', false, 'reason', 'rechten'); end if;
  if p_id is not null then
    select plek into v_oud from public.voorraad_diensten where id = p_id;
    if v_oud is null then return jsonb_build_object('ok', false, 'reason', 'weg'); end if;
    if not (v -> 'beheer') ? v_oud then return jsonb_build_object('ok', false, 'reason', 'rechten'); end if;
  end if;
  if p_begin !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or p_eind !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or p_begin = p_eind then
    return jsonb_build_object('ok', false, 'reason', 'tijd'); end if;
  p_naam := nullif(trim(coalesce(p_naam, '')), '');
  if p_mw is not null then
    if not exists (select 1 from public.voorraad_medewerkers where id = p_mw and actief) then
      return jsonb_build_object('ok', false, 'reason', 'medewerker'); end if;
    p_naam := null;
  end if;
  if p_naam is not null and length(p_naam) > 60 then return jsonb_build_object('ok', false, 'reason', 'naam'); end if;
  p_notitie := nullif(trim(coalesce(p_notitie, '')), '');
  if p_id is null then
    insert into public.voorraad_diensten (plek, datum, begin_t, eind_t, pauze, medewerker, naam, notitie, gepubliceerd, door)
    values (p_plek, p_datum, p_begin::time, p_eind::time, greatest(0, least(240, coalesce(p_pauze, 0))), p_mw, p_naam, left(p_notitie, 300),
            coalesce(p_pub, false), coalesce(v ->> 'naam', v ->> 'plek')) returning id into v_id;
  else
    update public.voorraad_diensten set plek = p_plek, datum = p_datum, begin_t = p_begin::time, eind_t = p_eind::time,
      pauze = greatest(0, least(240, coalesce(p_pauze, 0))), medewerker = p_mw, naam = p_naam, notitie = left(p_notitie, 300),
      gepubliceerd = coalesce(p_pub, false), door = coalesce(v ->> 'naam', v ->> 'plek'), updated_at = now()
    where id = p_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.voorraad_rooster_verwijderen(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb := public.voorraad_rooster_ik(p_token); v_plek text;
begin
  if v is null then raise exception 'geen toegang' using errcode = '28000'; end if;
  select plek into v_plek from public.voorraad_diensten where id = p_id;
  if v_plek is null then return jsonb_build_object('ok', true); end if;
  if not (v -> 'beheer') ? v_plek then return jsonb_build_object('ok', false, 'reason', 'rechten'); end if;
  update public.voorraad_klok set dienst = null where dienst = p_id;
  delete from public.voorraad_diensten where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- alle niet-gepubliceerde diensten in een periode publiceren (p_plekken leeg = alle afdelingen die je roostert)
create or replace function public.voorraad_rooster_publiceren(p_token text, p_van date, p_tot date, p_plekken text[]) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb := public.voorraad_rooster_ik(p_token); n int;
begin
  if v is null then raise exception 'geen toegang' using errcode = '28000'; end if;
  update public.voorraad_diensten d set gepubliceerd = true, updated_at = now()
  where d.datum between p_van and p_tot and not d.gepubliceerd and (v -> 'beheer') ? d.plek
    and (p_plekken is null or cardinality(p_plekken) = 0 or d.plek = any (p_plekken));
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'n', n);
end $$;

-- de diensten van week p_van (maandag) kopiëren naar week p_naar (maandag), als concept
create or replace function public.voorraad_rooster_kopieren(p_token text, p_van date, p_naar date, p_plekken text[]) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb := public.voorraad_rooster_ik(p_token); n int;
begin
  if v is null then raise exception 'geen toegang' using errcode = '28000'; end if;
  if extract(isodow from p_van) <> 1 or extract(isodow from p_naar) <> 1 or p_van = p_naar then
    return jsonb_build_object('ok', false, 'reason', 'week'); end if;
  insert into public.voorraad_diensten (plek, datum, begin_t, eind_t, pauze, medewerker, naam, notitie, gepubliceerd, door)
  select d.plek, d.datum + (p_naar - p_van), d.begin_t, d.eind_t, d.pauze, d.medewerker, d.naam, d.notitie, false, coalesce(v ->> 'naam', v ->> 'plek')
  from public.voorraad_diensten d
  where d.datum between p_van and p_van + 6 and (v -> 'beheer') ? d.plek
    and (p_plekken is null or cardinality(p_plekken) = 0 or d.plek = any (p_plekken))
    and (d.medewerker is null or exists (select 1 from public.voorraad_medewerkers m where m.id = d.medewerker and m.actief));
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'n', n);
end $$;

-- ---------- klokken op de tablet ----------
-- Admin koppelt een tablet aan een locatie; de sleutel komt één keer terug en blijft op de tablet staan
create or replace function public.voorraad_klok_koppelen(p_token text, p_loc text, p_naam text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_key text;
begin
  if not public.voorraad_is_admin(p_token) then raise exception 'geen toegang' using errcode = '28000'; end if;
  if p_loc not in ('floats', 'altstadt') then return jsonb_build_object('ok', false, 'reason', 'loc'); end if;
  v_key := encode(gen_random_bytes(32), 'hex');
  insert into public.voorraad_klokapparaten (token_hash, loc, naam)
  values (encode(digest(v_key, 'sha256'), 'hex'), p_loc, left(coalesce(nullif(trim(p_naam), ''), 'Tablet'), 60));
  return jsonb_build_object('ok', true, 'sleutel', v_key, 'loc', p_loc);
end $$;

create or replace function public.voorraad_klok_apparaten(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not public.voorraad_is_admin(p_token) then raise exception 'geen toegang' using errcode = '28000'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'loc', loc, 'naam', naam, 'actief', actief,
    'sinds', created_at, 'laatst', laatst) order by actief desc, created_at desc) from public.voorraad_klokapparaten), '[]'::jsonb);
end $$;

create or replace function public.voorraad_klok_apparaat_uit(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.voorraad_is_admin(p_token) then raise exception 'geen toegang' using errcode = '28000'; end if;
  update public.voorraad_klokapparaten set actief = false where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- welke tablet is dit (null = geen of uitgezet)
create or replace function public.voorraad_klok_app(p_sleutel text) returns public.voorraad_klokapparaten
language sql stable security definer set search_path = public, extensions as $$
  select a.* from public.voorraad_klokapparaten a
  where p_sleutel is not null and length(p_sleutel) = 64 and a.actief and a.token_hash = encode(digest(p_sleutel, 'sha256'), 'hex')
$$;

-- de tablet: locatie en wie er nu is ingeklokt (een open klok van meer dan 16 uur telt niet meer: vergeten uit te klokken)
create or replace function public.voorraad_klok_tablet(p_sleutel text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare a public.voorraad_klokapparaten := public.voorraad_klok_app(p_sleutel);
begin
  if a.id is null then return jsonb_build_object('ok', false, 'reason', 'tablet'); end if;
  update public.voorraad_klokapparaten set laatst = now() where id = a.id;
  return jsonb_build_object('ok', true, 'loc', a.loc, 'naam', a.naam,
    'aanwezig', coalesce((select jsonb_agg(jsonb_build_object('naam', m.naam, 'sinds', k.in_at, 'plek', k.plek) order by k.in_at)
      from public.voorraad_klok k join public.voorraad_medewerkers m on m.id = k.medewerker
      where k.loc = a.loc and k.uit_at is null and not k.weg and k.in_at > now() - interval '16 hours'), '[]'::jsonb));
end $$;

-- medewerkers van een locatie die deze code hebben (meestal één)
create or replace function public.voorraad_klok_zoek(p_loc text, p_code text) returns setof public.voorraad_medewerkers
language plpgsql stable security definer set search_path = public, extensions as $$
declare m public.voorraad_medewerkers;
begin
  for m in select * from public.voorraad_medewerkers x
           where x.actief and x.code_hash is not null
             and ('management' = any (x.plekken) or exists (select 1 from unnest(x.plekken) p where public.voorraad_rooster_loc(p) = p_loc))
  loop
    if crypt(p_code, m.code_hash) = m.code_hash then return next m; end if;
  end loop;
end $$;

-- code ingetypt op de tablet: wie ben je, ben je ingeklokt, en je dienst van vandaag.
-- p_mw kiest tussen meerdere mensen met dezelfde code; p_actie 'in' of 'uit' klokt meteen.
-- Rem op raden: hooguit 10 foute codes per kwartier per tablet.
create or replace function public.voorraad_klok_code(p_sleutel text, p_code text, p_mw uuid default null, p_actie text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  a public.voorraad_klokapparaten := public.voorraad_klok_app(p_sleutel); v_ip text; n int;
  v_list jsonb; m public.voorraad_medewerkers; k public.voorraad_klok; d record; v_vandaag date := (now() at time zone 'Europe/Amsterdam')::date;
begin
  if a.id is null then return jsonb_build_object('ok', false, 'reason', 'tablet'); end if;
  v_ip := 'klok:' || a.id::text;
  select count(*) into n from public.voorraad_pogingen where ip = v_ip and at > now() - interval '15 minutes';
  if n >= 10 then return jsonb_build_object('ok', false, 'reason', 'locked'); end if;
  if p_code is null or p_code !~ '^[0-9]{4,6}$' then
    insert into public.voorraad_pogingen (ip) values (v_ip);
    return jsonb_build_object('ok', false, 'reason', 'wrong');
  end if;
  select jsonb_agg(jsonb_build_object('id', z.id, 'naam', z.naam) order by lower(z.naam)) into v_list from public.voorraad_klok_zoek(a.loc, p_code) z;
  if v_list is null then
    insert into public.voorraad_pogingen (ip) values (v_ip);
    return jsonb_build_object('ok', false, 'reason', 'wrong');
  end if;
  if p_mw is null and jsonb_array_length(v_list) > 1 then return jsonb_build_object('ok', true, 'kies', v_list); end if;
  select * into m from public.voorraad_medewerkers where id = coalesce(p_mw, (v_list -> 0 ->> 'id')::uuid);
  if m.id is null or not exists (select 1 from jsonb_array_elements(v_list) e where e ->> 'id' = m.id::text) then
    return jsonb_build_object('ok', false, 'reason', 'wrong'); end if;
  update public.voorraad_klokapparaten set laatst = now() where id = a.id;

  select * into k from public.voorraad_klok where medewerker = m.id and uit_at is null and not weg
    and in_at > now() - interval '16 hours' order by in_at desc limit 1;
  -- de dienst van vandaag op deze locatie die het dichtst bij nu begint
  select x.id, x.plek, to_char(x.begin_t, 'HH24:MI') b, to_char(x.eind_t, 'HH24:MI') e into d
  from public.voorraad_diensten x
  where x.medewerker = m.id and x.gepubliceerd and x.datum = v_vandaag and public.voorraad_rooster_loc(x.plek) = a.loc
  order by abs(extract(epoch from ((x.datum + x.begin_t) - (now() at time zone 'Europe/Amsterdam')))) limit 1;

  if p_actie = 'in' then
    if k.id is not null then return jsonb_build_object('ok', false, 'reason', 'al_in', 'naam', m.naam, 'sinds', k.in_at); end if;
    insert into public.voorraad_klok (medewerker, loc, plek, dienst, in_at, apparaat)
    values (m.id, a.loc, coalesce(d.plek, (select p from unnest(m.plekken) p where public.voorraad_rooster_loc(p) = a.loc and p = any (public.voorraad_rooster_alle()) limit 1)),
            d.id, now(), a.id) returning * into k;
    return jsonb_build_object('ok', true, 'gedaan', 'in', 'naam', m.naam, 'tijd', k.in_at);
  elsif p_actie = 'uit' then
    if k.id is null then return jsonb_build_object('ok', false, 'reason', 'niet_in', 'naam', m.naam); end if;
    update public.voorraad_klok set uit_at = now() where id = k.id returning * into k;
    return jsonb_build_object('ok', true, 'gedaan', 'uit', 'naam', m.naam, 'tijd', k.uit_at, 'sinds', k.in_at);
  end if;
  return jsonb_build_object('ok', true, 'id', m.id, 'naam', m.naam, 'in', k.id is not null, 'sinds', k.in_at,
    'dienst', case when d.id is null then null else jsonb_build_object('plek', d.plek, 'begin', d.b, 'eind', d.e) end);
end $$;

-- ---------- uren ----------
-- management: geklokte tijden en diensten van de afdelingen die je roostert; medewerker: alleen de eigen
create or replace function public.voorraad_uren_lezen(p_token text, p_van date, p_tot date) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare v jsonb := public.voorraad_rooster_ik(p_token); v_beheer text[]; v_mw uuid;
begin
  if v is null then raise exception 'geen toegang' using errcode = '28000'; end if;
  if p_tot < p_van or p_tot - p_van > 62 then raise exception 'periode' using errcode = '22023'; end if;
  select coalesce(array_agg(x), '{}') into v_beheer from jsonb_array_elements_text(v -> 'beheer') x;
  v_mw := nullif(v ->> 'id', '')::uuid;
  return jsonb_build_object('ik', v,
    'klok', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'mw', k.medewerker, 'naam', m.naam, 'loc', k.loc, 'plek', k.plek,
        'dienst', k.dienst, 'in', k.in_at, 'uit', k.uit_at, 'pauze', k.pauze, 'correcties', k.correcties,
        'goed', k.goed_door, 'goedAt', k.goed_at) order by k.in_at)
      from public.voorraad_klok k join public.voorraad_medewerkers m on m.id = k.medewerker
      where not k.weg and (k.in_at at time zone 'Europe/Amsterdam')::date between p_van and p_tot
        and ((cardinality(v_beheer) > 0 and (k.plek = any (v_beheer) or (v ->> 'admin')::boolean
              or (k.plek is null and m.plekken && v_beheer)))
             or k.medewerker = v_mw)), '[]'::jsonb),
    'diensten', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'plek', d.plek, 'datum', d.datum,
        'begin', to_char(d.begin_t, 'HH24:MI'), 'eind', to_char(d.eind_t, 'HH24:MI'), 'pauze', d.pauze, 'mw', d.medewerker,
        'naam', coalesce(m.naam, d.naam), 'pub', d.gepubliceerd) order by d.datum, d.begin_t)
      from public.voorraad_diensten d left join public.voorraad_medewerkers m on m.id = d.medewerker
      where d.datum between p_van and p_tot
        and ((d.plek = any (v_beheer)) or (d.medewerker = v_mw and d.gepubliceerd))), '[]'::jsonb));
end $$;

-- geklokte tijd corrigeren of toevoegen (p_id null: iemand die vergat te klokken). Altijd met reden; de oude
-- waarden blijven in 'correcties' staan. Na een correctie is de goedkeuring weg.
create or replace function public.voorraad_uren_opslaan(p_token text, p_id uuid, p_mw uuid, p_plek text,
  p_in timestamptz, p_uit timestamptz, p_pauze int, p_reden text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb := public.voorraad_rooster_ik(p_token); k public.voorraad_klok; v_door text;
begin
  if v is null then raise exception 'geen toegang' using errcode = '28000'; end if;
  v_door := coalesce(v ->> 'naam', v ->> 'plek');
  p_reden := nullif(trim(coalesce(p_reden, '')), '');
  if p_reden is null then return jsonb_build_object('ok', false, 'reason', 'reden'); end if;
  if p_in is null or (p_uit is not null and (p_uit <= p_in or p_uit - p_in > interval '20 hours')) then
    return jsonb_build_object('ok', false, 'reason', 'tijd'); end if;
  if p_plek is null or not (v -> 'beheer') ? p_plek then return jsonb_build_object('ok', false, 'reason', 'rechten'); end if;
  if p_id is null then
    if not exists (select 1 from public.voorraad_medewerkers where id = p_mw) then return jsonb_build_object('ok', false, 'reason', 'medewerker'); end if;
    insert into public.voorraad_klok (medewerker, loc, plek, in_at, uit_at, pauze, correcties)
    values (p_mw, public.voorraad_rooster_loc(p_plek), p_plek, p_in, p_uit, p_pauze,
            jsonb_build_array(jsonb_build_object('door', v_door, 'at', now(), 'reden', left(p_reden, 200), 'nieuw', true)))
    returning * into k;
  else
    select * into k from public.voorraad_klok where id = p_id and not weg;
    if k.id is null then return jsonb_build_object('ok', false, 'reason', 'weg'); end if;
    if not ((v ->> 'admin')::boolean or k.plek = any (array(select jsonb_array_elements_text(v -> 'beheer')))
            or (k.plek is null and exists (select 1 from public.voorraad_medewerkers m where m.id = k.medewerker
                and m.plekken && array(select jsonb_array_elements_text(v -> 'beheer'))))) then
      return jsonb_build_object('ok', false, 'reason', 'rechten'); end if;
    update public.voorraad_klok set in_at = p_in, uit_at = p_uit, pauze = p_pauze, plek = p_plek, goed_door = null, goed_at = null,
      correcties = correcties || jsonb_build_array(jsonb_build_object('door', v_door, 'at', now(), 'reden', left(p_reden, 200),
        'oud', jsonb_build_object('in', k.in_at, 'uit', k.uit_at, 'pauze', k.pauze, 'plek', k.plek)))
    where id = p_id returning * into k;
  end if;
  return jsonb_build_object('ok', true, 'id', k.id);
end $$;

-- een geklokte tijd weghalen (bv. dubbel ingeklokt); blijft bewaard met 'weg'
create or replace function public.voorraad_uren_verwijderen(p_token text, p_id uuid, p_reden text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb := public.voorraad_rooster_ik(p_token); k public.voorraad_klok;
begin
  if v is null then raise exception 'geen toegang' using errcode = '28000'; end if;
  if nullif(trim(coalesce(p_reden, '')), '') is null then return jsonb_build_object('ok', false, 'reason', 'reden'); end if;
  select * into k from public.voorraad_klok where id = p_id and not weg;
  if k.id is null then return jsonb_build_object('ok', true); end if;
  if not ((v ->> 'admin')::boolean or k.plek = any (array(select jsonb_array_elements_text(v -> 'beheer')))) then
    return jsonb_build_object('ok', false, 'reason', 'rechten'); end if;
  update public.voorraad_klok set weg = true, correcties = correcties || jsonb_build_array(jsonb_build_object(
    'door', coalesce(v ->> 'naam', v ->> 'plek'), 'at', now(), 'reden', left(trim(p_reden), 200), 'weg', true)) where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- geklokte tijden goedkeuren (alleen afgesloten tijden, in afdelingen die je roostert)
create or replace function public.voorraad_uren_goedkeuren(p_token text, p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb := public.voorraad_rooster_ik(p_token); n int;
begin
  if v is null then raise exception 'geen toegang' using errcode = '28000'; end if;
  update public.voorraad_klok k set goed_door = coalesce(v ->> 'naam', v ->> 'plek'), goed_at = now()
  where k.id = any (p_ids) and not k.weg and k.uit_at is not null and k.goed_at is null
    and ((v ->> 'admin')::boolean or k.plek = any (array(select jsonb_array_elements_text(v -> 'beheer'))));
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'n', n);
end $$;

-- alleen via de API met een sessiesleutel of tabletsleutel; de hulpfuncties zijn niet los aan te roepen
revoke execute on function public.voorraad_rooster_ik(text), public.voorraad_klok_app(text), public.voorraad_klok_zoek(text, text)
  from public, anon, authenticated;
grant execute on function
  public.voorraad_rooster_lezen(text, date, date),
  public.voorraad_rooster_opslaan(text, uuid, text, date, text, text, int, uuid, text, text, boolean),
  public.voorraad_rooster_verwijderen(text, uuid),
  public.voorraad_rooster_publiceren(text, date, date, text[]),
  public.voorraad_rooster_kopieren(text, date, date, text[]),
  public.voorraad_klok_koppelen(text, text, text),
  public.voorraad_klok_apparaten(text),
  public.voorraad_klok_apparaat_uit(text, uuid),
  public.voorraad_klok_tablet(text),
  public.voorraad_klok_code(text, text, uuid, text),
  public.voorraad_uren_lezen(text, date, date),
  public.voorraad_uren_opslaan(text, uuid, uuid, text, timestamptz, timestamptz, int, text),
  public.voorraad_uren_verwijderen(text, uuid, text),
  public.voorraad_uren_goedkeuren(text, uuid[])
to anon, authenticated;
