-- Afdeling Stage (FLOATS › Hotel), 9 december 2026.
-- De plek 'floats-stage' werkt zoals housekeeping: eigen checklijsten en schrijft mee in het logboek van de receptie.
-- Hotelmanagement ziet de stage mee. Voor de testomgeving: python3 supabase/maak-test-sql.py --bestand stage.sql
-- Opnieuw uitvoeren kan zonder schade.

create or replace function public.voorraad_scope(p_plek text)
 returns text[] language sql immutable as $function$
  select case p_plek
    when 'mgmt-floats-hotel' then array['floats-receptie','floats-housekeeping','floats-stage','floats-technisch']
    when 'mgmt-floats-restaurant' then array['floats-keuken','floats-bar']
    when 'mgmt-altstadt' then array['altstadt-keuken','altstadt-bar']
  end
$function$;

create or replace function public.voorraad_logvan(p_plek text)
 returns text language sql immutable as $function$
  select case
    when p_plek in ('floats-housekeeping', 'floats-stage', 'floats-technisch', 'floats-keuken', 'floats-bar') then 'floats-receptie'
    when p_plek = 'altstadt-keuken' then 'altstadt-bar'
    else p_plek end
$function$;

create or replace function public.voorraad_admin_opslaan(p_token text, p_id uuid, p_naam text, p_plekken text[], p_actief boolean, p_code text)
 returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare v_id uuid := p_id; m record; c record; v_ok text[] := array['floats-receptie','floats-housekeeping','floats-stage','floats-technisch','mgmt-floats-hotel',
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
    delete from public.voorraad_sessies s where s.medewerker = p_id
      and (not coalesce(p_actief, true) or (p_code is not null and p_code <> '') or not (s.plek = any (p_plekken)));
    update public.voorraad_sessies set naam = p_naam where medewerker = p_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $function$;
