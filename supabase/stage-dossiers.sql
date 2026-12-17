-- Stage Front Office: dossiers per stagiair (FLOATS › Hotel), 9 december 2026.
-- Uitvoeren na stage.sql. Voor de testomgeving: python3 supabase/maak-test-sql.py --bestand stage-dossiers.sql
-- Opnieuw uitvoeren kan zonder schade.
--
-- Documenten:
--   'stage/inhoud'          de inhoud van het programma (weken, missies, quiz, flashcards …); alleen management wijzigt
--   'stage/<id>'            wat de stagiair zelf invult (id = de medewerker-id van de stagiair)
--   'stage/<id>_bg'         wat de begeleider invult en aftekent, met wie de begeleider is (bgId)
-- Wie mag wat:
--   management (Admin en FLOATS › Hotel › Management): alles, en dossiers aanmaken en een begeleider toewijzen
--   de stagiair (eigen persoonlijke code): leest beide delen van het eigen dossier, schrijft alleen 'stage/<id>'
--   de begeleider (een medewerker met zijn eigen code, op welke afdeling ook): leest beide delen van de dossiers
--     waar hij begeleider is, schrijft alleen het begeleidersdeel en kan de toewijzing niet veranderen
--   de tweede begeleider (bg2Id, ook een medewerker met eigen code): leest beide delen, schrijft niets
-- Deze documenten gaan niet via voorraad_lezen/schrijven maar via de functies hieronder (voorraad_stage_*).

alter table public.voorraad_docs drop constraint if exists voorraad_docs_path_check;
alter table public.voorraad_docs add constraint voorraad_docs_path_check
  check (path ~ '^(catalog|counts|temp|templog|check|checklog|haccp|haccplog|park|parklog|inkoop|inkooplog|logboek|logfoto|kamer|verkoop|derving|stage)/[A-Za-z0-9_.-]{1,80}$');

-- wie is er ingelogd: afdeling, medewerker en of dit management is
create or replace function public.voorraad_stage_ik(p_token text) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('plek', s.plek, 'id', s.medewerker, 'naam', s.naam,
                            'beheer', s.plek in ('management', 'mgmt-floats-hotel'))
  from public.voorraad_sessies s
  where p_token is not null and length(p_token) = 64
    and s.token_hash = encode(digest(p_token, 'sha256'), 'hex') and s.expires_at > now() and s.plek is not null
$$;

create or replace function public.voorraad_stage_mag(p_plek text, p_mw uuid, p_path text, p_schrijf boolean) returns boolean
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_id text := split_part(p_path, '/', 2); v_sid text; v_bg boolean;
begin
  if split_part(p_path, '/', 1) <> 'stage' or p_plek is null then return false; end if;
  if p_plek in ('management', 'mgmt-floats-hotel') then return true; end if;
  if v_id = 'inhoud' then return not p_schrijf and p_mw is not null; end if;
  if p_mw is null or v_id !~ '^[0-9a-f-]{36}(_bg)?$' then return false; end if;
  v_sid := left(v_id, 36); v_bg := v_id like '%\_bg';
  -- de stagiair zelf
  if v_sid = p_mw::text then return not (p_schrijf and v_bg); end if;
  -- de begeleider van dit dossier
  if exists (select 1 from public.voorraad_docs d where d.path = 'stage/' || v_sid || '_bg' and d.data ->> 'bgId' = p_mw::text) then
    return not p_schrijf or v_bg;
  end if;
  -- de tweede begeleider kijkt alleen mee
  if exists (select 1 from public.voorraad_docs d where d.path = 'stage/' || v_sid || '_bg' and d.data ->> 'bg2Id' = p_mw::text) then
    return not p_schrijf;
  end if;
  return false;
end $$;

create or replace function public.voorraad_stage_lezen(p_token text, p_since timestamptz default null)
returns table (path text, data jsonb, updated_at timestamptz)
language plpgsql stable security definer set search_path = public, extensions as $$
declare v jsonb := public.voorraad_stage_ik(p_token);
begin
  if v is null then raise exception 'geen toegang' using errcode = '28000'; end if;
  return query
    select d.path, d.data, d.updated_at from public.voorraad_docs d
    where d.path like 'stage/%' and (p_since is null or d.updated_at > p_since)
      and public.voorraad_stage_mag(v ->> 'plek', (v ->> 'id')::uuid, d.path, false);
end $$;

create or replace function public.voorraad_stage_schrijven(p_token text, p_path text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb := public.voorraad_stage_ik(p_token); v_old jsonb; r jsonb;
begin
  if v is null then raise exception 'geen toegang' using errcode = '28000'; end if;
  if not public.voorraad_stage_mag(v ->> 'plek', (v ->> 'id')::uuid, p_path, true) then
    raise exception 'niet toegestaan' using errcode = '42501';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'ongeldig' using errcode = '22023'; end if;
  -- een begeleider kan de toewijzing (stagiair, begeleider, tweede begeleider) niet veranderen
  if not (v ->> 'beheer')::boolean and p_path like 'stage/%\_bg' then
    select d.data into v_old from public.voorraad_docs d where d.path = p_path;
    if v_old is null or p_data ->> 'bgId' is distinct from v_old ->> 'bgId' or p_data ->> 'sId' is distinct from v_old ->> 'sId'
       or p_data ->> 'bg2Id' is distinct from v_old ->> 'bg2Id' then
      raise exception 'niet toegestaan' using errcode = '42501';
    end if;
  end if;
  insert into public.voorraad_docs as d (path, data) values (p_path, p_data)
  on conflict (path) do update set data = excluded.data
  returning jsonb_build_object('data', d.data, 'updated_at', d.updated_at) into r;
  return r;
end $$;

-- een dossier verwijderen (alleen management); de laatste inhoud blijft bewaard in de history-tabel
create or replace function public.voorraad_stage_verwijderen(p_token text, p_id text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb := public.voorraad_stage_ik(p_token);
begin
  if v is null then raise exception 'geen toegang' using errcode = '28000'; end if;
  if not (v ->> 'beheer')::boolean then raise exception 'niet toegestaan' using errcode = '42501'; end if;
  if p_id !~ '^[0-9a-f-]{36}$' then return jsonb_build_object('ok', false); end if;
  insert into public.voorraad_docs_history (path, data)
    select d.path, d.data from public.voorraad_docs d where d.path in ('stage/' || p_id, 'stage/' || p_id || '_bg');
  delete from public.voorraad_docs d where d.path in ('stage/' || p_id, 'stage/' || p_id || '_bg');
  return jsonb_build_object('ok', true);
end $$;

-- medewerkers van FLOATS › Hotel (zonder codes): om een stagiair en begeleider te kiezen (alleen management)
create or replace function public.voorraad_stage_mensen(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare v jsonb := public.voorraad_stage_ik(p_token);
begin
  if v is null then raise exception 'geen toegang' using errcode = '28000'; end if;
  if not (v ->> 'beheer')::boolean then raise exception 'niet toegestaan' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'naam', m.naam, 'plekken', to_jsonb(m.plekken)) order by lower(m.naam))
    from public.voorraad_medewerkers m
    where m.actief and m.plekken && array['floats-receptie','floats-housekeeping','floats-stage','floats-technisch','mgmt-floats-hotel','management']), '[]'::jsonb);
end $$;

-- rechten: de hulpfunctie niet van buiten; de rest alleen met een geldige sessiesleutel (dat controleren ze zelf)
revoke execute on function public.voorraad_stage_mag(text, uuid, text, boolean) from public, anon, authenticated;
revoke execute on function public.voorraad_stage_ik(text), public.voorraad_stage_lezen(text, timestamptz),
  public.voorraad_stage_schrijven(text, text, jsonb), public.voorraad_stage_verwijderen(text, text),
  public.voorraad_stage_mensen(text) from public;
grant execute on function public.voorraad_stage_ik(text), public.voorraad_stage_lezen(text, timestamptz),
  public.voorraad_stage_schrijven(text, text, jsonb), public.voorraad_stage_verwijderen(text, text),
  public.voorraad_stage_mensen(text) to anon, authenticated;
