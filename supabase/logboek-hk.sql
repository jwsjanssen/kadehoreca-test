-- Logboek ook voor housekeeping, en foto's bij het logboek (december 2026). Uitvoeren NA schema.sql en medewerkers.sql;
-- voor de testomgeving:  python3 supabase/maak-test-sql.py --bestand logboek-hk.sql
-- LET OP: supabase/technische-dienst.sql (uitvoeren na dit bestand) vervangt voorraad_scope, voorraad_logvan, voorraad_mag,
-- voorraad_lezen, voorraad_schrijven, voorraad_bijwerken, voorraad_foto en voorraad_admin_opslaan. Voer hem na dit bestand opnieuw uit.
-- Foto's staan los van de notities, in 'logfoto/<plek>_<notitie>-<nr>' = {page, img:'data:image/jpeg;base64,…', w, h},
-- zodat ze alleen worden geladen als iemand een notitie met foto bekijkt. De site verkleint ze vooraf (± 50 kB).
alter table public.voorraad_docs drop constraint if exists voorraad_docs_path_check;
alter table public.voorraad_docs add constraint voorraad_docs_path_check
  check (path ~ '^(catalog|counts|temp|templog|check|checklog|haccp|haccplog|park|parklog|inkoop|inkooplog|logboek|logfoto|kamer|verkoop|derving)/[A-Za-z0-9_.-]{1,80}$');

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

-- het gewone lezen slaat de foto's over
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

-- Eén foto ophalen (alleen 'logfoto/...', en alleen als de afdeling bij dat logboek mag).
create or replace function public.voorraad_foto(p_token text, p_path text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_plek text := public.voorraad_sessie_plek(p_token);
begin
  if v_plek is null then
    raise exception 'geen toegang' using errcode = '28000';
  end if;
  if split_part(p_path, '/', 1) <> 'logfoto' or not public.voorraad_mag(v_plek, p_path) then
    raise exception 'niet toegestaan voor deze afdeling' using errcode = '42501';
  end if;
  return (select d.data from public.voorraad_docs d where d.path = p_path);
end $$;
revoke execute on function public.voorraad_foto(text, text) from public;
grant execute on function public.voorraad_foto(text, text) to anon, authenticated;

revoke execute on function public.voorraad_logvan(text) from public, anon, authenticated;
