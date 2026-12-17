-- Inloggen per medewerker (december 2026). Uitvoeren NA schema.sql; voor de testomgeving:
--   python3 supabase/maak-test-sql.py --bestand medewerkers.sql
-- LET OP: supabase/technische-dienst.sql (uitvoeren na dit bestand) vervangt voorraad_scope, voorraad_logvan, voorraad_mag,
-- voorraad_lezen, voorraad_schrijven, voorraad_bijwerken, voorraad_foto en voorraad_admin_opslaan. Voer hem na dit bestand opnieuw uit.
-- Indeling bij het inloggen:
--   FLOATS › Hotel (receptie, housekeeping, management) en Restaurant (keuken, bar, management)
--   ALTSTADT (keuken, bar, management)
--   ADMIN (= de plek 'management': ziet alles en beheert medewerkers en codes)
-- Management van een onderdeel is een eigen plek: mgmt-floats-hotel, mgmt-floats-restaurant, mgmt-altstadt.
-- Die ziet alles van de afdelingen eronder; restaurant- en ALTSTADT-management ook de inkoop van hun locatie.
-- Elke medewerker heeft een eigen code (4 tot 6 cijfers) en één of meer afdelingen. Bij het inloggen kiest
-- iemand de afdeling en voert de eigen code in; de sessie weet dan de naam. De oude afdelingscodes
-- (voorraad_codes) blijven werken tot ADMIN ze uitzet.

create table if not exists public.voorraad_medewerkers (
  id         uuid primary key default gen_random_uuid(),
  naam       text not null check (length(naam) between 1 and 60),
  code_hash  text,
  plekken    text[] not null default '{}',
  actief     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.voorraad_medewerkers enable row level security;
revoke all on public.voorraad_medewerkers from public, anon, authenticated;
alter table public.voorraad_sessies add column if not exists naam text;
alter table public.voorraad_sessies add column if not exists medewerker uuid;

-- de afdelingen onder een management-plek
create or replace function public.voorraad_scope(p_plek text) returns text[]
language sql immutable as $$
  select case p_plek
    when 'mgmt-floats-hotel' then array['floats-receptie','floats-housekeeping']
    when 'mgmt-floats-restaurant' then array['floats-keuken','floats-bar']
    when 'mgmt-altstadt' then array['altstadt-keuken','altstadt-bar']
  end
$$;

-- welk logboek een afdeling gebruikt: housekeeping deelt het logboek van de receptie (plekken.js: logVan)
create or replace function public.voorraad_logvan(p_plek text) returns text
language sql immutable as $$
  select case p_plek when 'floats-housekeeping' then 'floats-receptie' else p_plek end
$$;

-- Wat mag een plek lezen en schrijven? ADMIN (management) alles. Een afdeling alleen haar eigen documenten:
-- de productlijst van haar locatie, haar eigen tellingen (bar: <locatie>_<week>, anders <plek>_<week>)
-- en de documenten die met haar plek beginnen. Het logboek (en de foto's erbij) is van de afdeling waarvan ze
-- het logboek gebruikt (voorraad_logvan): housekeeping schrijft in het logboek van de receptie. Management van een onderdeel: alles van de afdelingen
-- eronder, het actielog daarvan en (restaurant, ALTSTADT) de inkoop van de locatie.
create or replace function public.voorraad_mag(p_plek text, p_path text) returns boolean
language sql immutable as $$
  select case
    when p_plek is null then false
    when p_plek = 'management' then true
    when p_plek like 'mgmt-%' then coalesce((
      select bool_or(public.voorraad_mag(s, p_path) or split_part(p_path, '/', 2) like 'log\_' || s || '\_%')
      from unnest(public.voorraad_scope(p_plek)) s), false)
      or (p_plek in ('mgmt-floats-restaurant', 'mgmt-altstadt')
          and split_part(p_path, '/', 1) in ('inkoop', 'inkooplog')
          and (split_part(p_path, '/', 2) = split_part(p_plek, '-', 2) or split_part(p_path, '/', 2) like split_part(p_plek, '-', 2) || '\_%'))
    else (
      select case
        when x.k in ('logboek', 'logfoto') then x.id = public.voorraad_logvan(p_plek) or x.id like public.voorraad_logvan(p_plek) || '\_%'
        when x.k = 'catalog' then x.id = x.loc
        when x.k = 'counts' then x.id like (case when x.dept = 'bar' then x.loc else p_plek end) || '\_%'
        when x.k in ('inkoop', 'inkooplog') then false
        else x.id = p_plek or x.id like p_plek || '\_%'
      end
      from (select split_part(p_path, '/', 1) as k, split_part(p_path, '/', 2) as id,
                   split_part(p_plek, '-', 1) as loc, split_part(p_plek, '-', 2) as dept) x)
  end
$$;

-- Inloggen: eerst de persoonlijke codes van de medewerkers van die afdeling, daarna de oude afdelingscode.
-- Rem op raden: hooguit 6 foute pogingen per kwartier per adres en 40 per uur in totaal.
create or replace function public.voorraad_login(p_code text, p_plek text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_ip text; v_hash text; v_token text; n_ip int; n_all int; m record; v_naam text; v_id uuid;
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
  if p_code is null or length(p_code) > 64 or p_plek is null then
    insert into public.voorraad_pogingen (ip) values (v_ip);
    return jsonb_build_object('ok', false, 'reason', 'wrong');
  end if;

  for m in select id, naam, code_hash from public.voorraad_medewerkers
           where actief and code_hash is not null and p_plek = any (plekken) loop
    if crypt(p_code, m.code_hash) = m.code_hash then v_naam := m.naam; v_id := m.id; exit; end if;
  end loop;
  if v_id is null then
    select code_hash into v_hash from public.voorraad_codes where plek = p_plek;
    if v_hash is null or crypt(p_code, v_hash) <> v_hash then
      insert into public.voorraad_pogingen (ip) values (v_ip);
      return jsonb_build_object('ok', false, 'reason', 'wrong');
    end if;
  end if;

  v_token := encode(gen_random_bytes(32), 'hex');
  delete from public.voorraad_sessies where expires_at < now();
  insert into public.voorraad_sessies (token_hash, expires_at, plek, naam, medewerker)
  values (encode(digest(v_token, 'sha256'), 'hex'), now() + interval '180 days', p_plek, v_naam, v_id);
  return jsonb_build_object('ok', true, 'token', v_token, 'plek', p_plek, 'naam', v_naam);
end $$;

-- ---------- beheer (alleen ADMIN) ----------
create or replace function public.voorraad_is_admin(p_token text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select public.voorraad_sessie_plek(p_token) = 'management';
$$;

-- alle medewerkers (zonder codes) en welke afdelingen nog een oude afdelingscode hebben
create or replace function public.voorraad_admin_lijst(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not public.voorraad_is_admin(p_token) then raise exception 'geen toegang' using errcode = '28000'; end if;
  return jsonb_build_object(
    'medewerkers', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'naam', naam, 'plekken', to_jsonb(plekken), 'actief', actief,
        'code', code_hash is not null, 'bijgewerkt', updated_at) order by lower(naam)) from public.voorraad_medewerkers), '[]'::jsonb),
    'afdelingscodes', coalesce((select jsonb_agg(plek order by plek) from public.voorraad_codes), '[]'::jsonb));
end $$;

-- medewerker toevoegen of wijzigen. p_code leeg = code niet wijzigen. Een code mag niet gelijk zijn aan die van
-- een andere actieve medewerker met een gedeelde afdeling, of aan de oude code van zo'n afdeling.
create or replace function public.voorraad_admin_opslaan(p_token text, p_id uuid, p_naam text, p_plekken text[], p_actief boolean, p_code text)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid := p_id; m record; c record; v_ok text[] := array['floats-receptie','floats-housekeeping','mgmt-floats-hotel',
  'floats-keuken','floats-bar','mgmt-floats-restaurant','altstadt-keuken','altstadt-bar','mgmt-altstadt','management'];
begin
  if not public.voorraad_is_admin(p_token) then raise exception 'geen toegang' using errcode = '28000'; end if;
  p_naam := trim(coalesce(p_naam, ''));
  if p_naam = '' or length(p_naam) > 60 then return jsonb_build_object('ok', false, 'reason', 'naam'); end if;
  if p_plekken is null or cardinality(p_plekken) = 0 or not (p_plekken <@ v_ok) then return jsonb_build_object('ok', false, 'reason', 'plekken'); end if;
  if p_code is not null and p_code <> '' then
    if p_code !~ '^[0-9]{4,6}$' then return jsonb_build_object('ok', false, 'reason', 'code'); end if;
    for m in select id, code_hash from public.voorraad_medewerkers
             where actief and code_hash is not null and plekken && p_plekken and id is distinct from p_id loop
      if crypt(p_code, m.code_hash) = m.code_hash then return jsonb_build_object('ok', false, 'reason', 'dubbel'); end if;
    end loop;
    for c in select code_hash from public.voorraad_codes where plek = any (p_plekken) loop
      if crypt(p_code, c.code_hash) = c.code_hash then return jsonb_build_object('ok', false, 'reason', 'dubbel'); end if;
    end loop;
  elsif p_id is null then
    return jsonb_build_object('ok', false, 'reason', 'code');
  end if;
  if p_id is null then
    insert into public.voorraad_medewerkers (naam, plekken, actief, code_hash)
    values (p_naam, p_plekken, coalesce(p_actief, true), crypt(p_code, gen_salt('bf', 8))) returning id into v_id;
  else
    update public.voorraad_medewerkers set naam = p_naam, plekken = p_plekken, actief = coalesce(p_actief, true), updated_at = now(),
      code_hash = case when p_code is not null and p_code <> '' then crypt(p_code, gen_salt('bf', 8)) else code_hash end
    where id = p_id;
    if not found then return jsonb_build_object('ok', false, 'reason', 'weg'); end if;
    -- wie niet meer actief is, een andere code of minder afdelingen heeft: opnieuw inloggen
    delete from public.voorraad_sessies s where s.medewerker = p_id
      and (not coalesce(p_actief, true) or (p_code is not null and p_code <> '') or not (s.plek = any (p_plekken)));
    update public.voorraad_sessies set naam = p_naam where medewerker = p_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.voorraad_admin_verwijderen(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.voorraad_is_admin(p_token) then raise exception 'geen toegang' using errcode = '28000'; end if;
  delete from public.voorraad_sessies where medewerker = p_id;
  delete from public.voorraad_medewerkers where id = p_id;
  return jsonb_build_object('ok', found);
end $$;

-- oude afdelingscode uitzetten (wie daarmee is ingelogd, moet opnieuw inloggen met een eigen code)
create or replace function public.voorraad_admin_afdelingscode_uit(p_token text, p_plek text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.voorraad_is_admin(p_token) then raise exception 'geen toegang' using errcode = '28000'; end if;
  if p_plek = 'management' then return jsonb_build_object('ok', false, 'reason', 'admin'); end if;
  delete from public.voorraad_codes where plek = p_plek;
  delete from public.voorraad_sessies where plek = p_plek and medewerker is null;
  return jsonb_build_object('ok', true);
end $$;

grant execute on function public.voorraad_admin_lijst(text), public.voorraad_admin_opslaan(text, uuid, text, text[], boolean, text),
  public.voorraad_admin_verwijderen(text, uuid), public.voorraad_admin_afdelingscode_uit(text, text) to anon, authenticated;
revoke execute on function public.voorraad_scope(text), public.voorraad_is_admin(text) from public, anon, authenticated;
