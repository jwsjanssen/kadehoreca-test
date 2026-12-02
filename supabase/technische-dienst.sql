-- Afdeling Technische dienst en het logboek voor elke afdeling (december 2026). Uitvoeren NA schema.sql, medewerkers.sql en logboek-hk.sql;
-- voor de testomgeving:  python3 supabase/maak-test-sql.py --bestand technische-dienst.sql
-- De plek 'floats-technisch' (FLOATS › Hotel) ziet alleen het logboek van de receptie, en daarvan alleen de
-- notities voor de technische dienst: afdeling 'Technische dienst' of gericht aan 'Technische dienst'.
-- De database filtert zelf; de andere notities (met gastnamen) komen nooit bij deze plek.
-- Wat de technische dienst mag: zo'n notitie afhandelen, weer openzetten of aanvullen, en zelf een nieuwe
-- notitie voor de technische dienst maken (met foto's). Geen productlijst, tellingen, parkeren of andere notities.
-- Eigen documenten ('check/floats-technisch', ...) mogen wel: daar komen later de checklijsten.
-- Elke afdeling heeft de logboekknop: FLOATS schrijft in het logboek van de receptie, ALTSTADT in dat van de bar
-- (voorraad_logvan). Een notitie verwijderen kan alleen management; een afdeling kan ook geen bestaand
-- maanddocument overschrijven (alleen aanvullen via bijwerken).

-- de afdelingen onder een management-plek
create or replace function public.voorraad_scope(p_plek text) returns text[]
language sql immutable as $$
  select case p_plek
    when 'mgmt-floats-hotel' then array['floats-receptie','floats-housekeeping','floats-technisch']
    when 'mgmt-floats-restaurant' then array['floats-keuken','floats-bar']
    when 'mgmt-altstadt' then array['altstadt-keuken','altstadt-bar']
  end
$$;

-- welk logboek een afdeling gebruikt (plekken.js: logVan)
create or replace function public.voorraad_logvan(p_plek text) returns text
language sql immutable as $$
  select case
    when p_plek in ('floats-housekeeping', 'floats-technisch', 'floats-keuken', 'floats-bar') then 'floats-receptie'
    when p_plek = 'altstadt-keuken' then 'altstadt-bar'
    else p_plek end
$$;

-- ziet deze afdeling maar een deel van het logboek? (plekken.js: logFilter)
create or replace function public.voorraad_logfilter(p_plek text) returns text
language sql immutable as $$
  select case p_plek when 'floats-technisch' then 'Technische dienst' end
$$;

-- hoort een notitie bij dat deel: (een van de) afdeling(en) of "Gericht aan"
create or replace function public.voorraad_logpast(p_e jsonb, p_f text) returns boolean
language sql immutable as $$
  select coalesce(jsonb_typeof(p_e) = 'object' and (p_e ->> 'dept' = p_f
    or (jsonb_typeof(p_e -> 'depts') = 'array' and (p_e -> 'depts') ? p_f)
    or (jsonb_typeof(p_e -> 'to') = 'array' and (p_e -> 'to') ? p_f)), false)
$$;

-- de inhoud van een document zoals deze afdeling hem mag zien
create or replace function public.voorraad_logzicht(p_plek text, p_path text, p_data jsonb) returns jsonb
language sql immutable as $$
  select case
    when public.voorraad_logfilter(p_plek) is null or split_part(p_path, '/', 1) <> 'logboek'
         or jsonb_typeof(p_data -> 'e') <> 'object' then p_data
    else jsonb_set(p_data, '{e}', coalesce((select jsonb_object_agg(x.k, x.v) from jsonb_each(p_data -> 'e') x(k, v)
                                            where public.voorraad_logpast(x.v, public.voorraad_logfilter(p_plek))), '{}'::jsonb))
  end
$$;

-- Wat mag een plek lezen en schrijven? (zie medewerkers.sql; hier met de technische dienst erbij)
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
        -- een afdeling die alleen een deel van het logboek ziet, heeft geen productlijst en tellingen
        when public.voorraad_logfilter(p_plek) is not null and x.k in ('catalog', 'counts') then false
        when x.k = 'catalog' then x.id = x.loc
        when x.k = 'counts' then x.id like (case when x.dept = 'bar' then x.loc else p_plek end) || '\_%'
        when x.k in ('inkoop', 'inkooplog') then false
        else x.id = p_plek or x.id like p_plek || '\_%'
      end
      from (select split_part(p_path, '/', 1) as k, split_part(p_path, '/', 2) as id,
                   split_part(p_plek, '-', 1) as loc, split_part(p_plek, '-', 2) as dept) x)
  end
$$;

-- mag deze afdeling deze wijziging in het logboek doen?
create or replace function public.voorraad_logcheck(p_plek text, p_path text, p_patch jsonb, p_nieuw boolean) returns boolean
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_f text := public.voorraad_logfilter(p_plek); v_k text; v_v jsonb; v_old jsonb;
begin
  if p_plek = 'management' or p_plek like 'mgmt-%' then return true; end if;
  -- een afdeling: de instelling van het logboek (afdelingen, namen) alleen via Admin
  if split_part(p_path, '/', 1) = 'logboek' and split_part(p_path, '/', 2) not like '%\_%' then return false; end if;
  -- een afdeling: geen notitie verwijderen en geen bestaand maanddocument overschrijven
  if split_part(p_path, '/', 1) = 'logboek' and split_part(p_path, '/', 2) like '%\_%' then
    if p_nieuw and exists (select 1 from public.voorraad_docs d where d.path = p_path) then return false; end if;
    if jsonb_typeof(p_patch -> 'e') = 'object' and exists (select 1 from jsonb_each(p_patch -> 'e') x(k, v)
         where jsonb_typeof(x.v) <> 'object' or x.v ? 'gone') then return false; end if;
  end if;
  if v_f is null then return true; end if;
  if split_part(p_path, '/', 1) = 'logfoto' then
    -- een foto alleen nieuw toevoegen, nooit overschrijven of wijzigen
    return p_nieuw and not exists (select 1 from public.voorraad_docs d where d.path = p_path);
  end if;
  if split_part(p_path, '/', 1) <> 'logboek' then return true; end if;
  if split_part(p_path, '/', 2) not like '%\_%' then return false; end if;   -- de instelling van het logboek
  if exists (select 1 from jsonb_object_keys(p_patch) k where k not in ('e', 'page')) then return false; end if;
  if p_nieuw and exists (select 1 from public.voorraad_docs d where d.path = p_path) then return false; end if;
  if jsonb_typeof(coalesce(p_patch -> 'e', '{}'::jsonb)) <> 'object' then return false; end if;
  for v_k, v_v in select * from jsonb_each(coalesce(p_patch -> 'e', '{}'::jsonb)) loop
    select d.data -> 'e' -> v_k into v_old from public.voorraad_docs d where d.path = p_path;
    if v_old is null or v_old = 'null'::jsonb then
      -- nieuwe notitie: moet voor de technische dienst zijn en mag niet al verwijderd zijn
      if not public.voorraad_logpast(v_v, v_f) or v_v ? 'gone' then return false; end if;
    else
      -- bestaande notitie: alleen die van de technische dienst, en alleen afhandelen, openzetten of aanvullen
      if not public.voorraad_logpast(v_old, v_f) then return false; end if;
      if jsonb_typeof(v_v) <> 'object' or exists (select 1 from jsonb_object_keys(v_v) k where k not in ('f', 'done', 'reopen')) then return false; end if;
    end if;
  end loop;
  return true;
end $$;

-- p_prefixes: alleen documenten van die soorten, bv. '{temp,templog}'. Leeg = alles.
create or replace function public.voorraad_lezen(p_token text, p_since timestamptz default null, p_prefixes text[] default null)
returns table (path text, data jsonb, updated_at timestamptz)
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_plek text := public.voorraad_sessie_plek(p_token);
begin
  if v_plek is null then
    raise exception 'geen toegang' using errcode = '28000';
  end if;
  return query
    select d.path, public.voorraad_logzicht(v_plek, d.path, d.data), d.updated_at from public.voorraad_docs d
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
  if not public.voorraad_mag(v_plek, p_path) or not public.voorraad_logcheck(v_plek, p_path, p_data, true) then
    raise exception 'niet toegestaan voor deze afdeling' using errcode = '42501';
  end if;
  perform set_config('kade.plek', v_plek, true);
  insert into public.voorraad_docs as d (path, data) values (p_path, p_data)
  on conflict (path) do update set data = excluded.data
  returning jsonb_build_object('data', public.voorraad_logzicht(v_plek, d.path, d.data), 'updated_at', d.updated_at) into r;
  return r;
end $$;

create or replace function public.voorraad_bijwerken(p_token text, p_path text, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r jsonb; v_plek text := public.voorraad_sessie_plek(p_token);
begin
  if v_plek is null then
    raise exception 'geen toegang' using errcode = '28000';
  end if;
  if not public.voorraad_mag(v_plek, p_path) or not public.voorraad_logcheck(v_plek, p_path, p_patch, false) then
    raise exception 'niet toegestaan voor deze afdeling' using errcode = '42501';
  end if;
  perform set_config('kade.plek', v_plek, true);
  update public.voorraad_docs d
     set data = public.voorraad_deep_merge(d.data, p_patch)
   where d.path = p_path
   returning jsonb_build_object('data', public.voorraad_logzicht(v_plek, d.path, d.data), 'updated_at', d.updated_at) into r;
  if r is null then
    raise exception 'document % bestaat niet', p_path using errcode = 'P0002';
  end if;
  return r;
end $$;

-- Eén foto ophalen; de technische dienst alleen foto's bij haar eigen notities.
create or replace function public.voorraad_foto(p_token text, p_path text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_plek text := public.voorraad_sessie_plek(p_token); v_f text; v_id text;
begin
  if v_plek is null then
    raise exception 'geen toegang' using errcode = '28000';
  end if;
  if split_part(p_path, '/', 1) <> 'logfoto' or not public.voorraad_mag(v_plek, p_path) then
    raise exception 'niet toegestaan voor deze afdeling' using errcode = '42501';
  end if;
  v_f := public.voorraad_logfilter(v_plek);
  if v_f is not null then
    -- logfoto/<plek>_<notitie>-<nr>
    v_id := regexp_replace(substr(split_part(p_path, '/', 2), length(public.voorraad_logvan(v_plek)) + 2), '-[0-9]+$', '');
    if not exists (select 1 from public.voorraad_docs d
                   where d.path like 'logboek/' || public.voorraad_logvan(v_plek) || '\_%'
                     and public.voorraad_logpast(d.data -> 'e' -> v_id, v_f)) then
      raise exception 'niet toegestaan voor deze afdeling' using errcode = '42501';
    end if;
  end if;
  return (select d.data from public.voorraad_docs d where d.path = p_path);
end $$;

-- medewerkers kunnen ook bij de technische dienst horen
create or replace function public.voorraad_admin_opslaan(p_token text, p_id uuid, p_naam text, p_plekken text[], p_actief boolean, p_code text)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid := p_id; m record; c record; v_ok text[] := array['floats-receptie','floats-housekeeping','floats-technisch','mgmt-floats-hotel',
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

revoke execute on function public.voorraad_logfilter(text), public.voorraad_logpast(jsonb, text), public.voorraad_logzicht(text, text, jsonb),
  public.voorraad_logcheck(text, text, jsonb, boolean) from public, anon, authenticated;
