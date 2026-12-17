-- Inkoop automatisch verwerken (december 2026). Uitvoeren NA schema.sql;
-- voor de testomgeving:  python3 supabase/maak-test-sql.py --bestand inkoop-automatisch.sql
-- Na het aanleveren draait tools/inkoop-verwerken.js (via tools/inkoop-aanleveren.py). Dat script gebruikt dezelfde
-- inkoopsleutel als het aanleveren en mag daarmee:
--  - lezen: productlijsten, 'geen voorraad', facturen en tellingen (voorraad_inkoop_lezen);
--  - schrijven, alleen in die soorten documenten (voorraad_inkoop_schrijven): een factuur met alleen bekende producten
--    goedkeuren, diensten en onleesbare bonnen opzij zetten, en de geleverde aantallen bij de juiste telling zetten.
-- Een wijziging wordt samengevoegd (deep merge) en in het parkeer-/wijzigingslogboek staat 'inkoopronde' als plek.

create or replace function public.voorraad_inkoop_lezen(p_sleutel text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not public.voorraad_inkoop_ok(p_sleutel) then
    raise exception 'geen toegang' using errcode = '28000';
  end if;
  return coalesce((select jsonb_object_agg(d.path, d.data) from public.voorraad_docs d
    where d.path ~ '^(catalog/(floats|altstadt)|inkoop/(floats|altstadt)|inkooplog/[a-z]+_[0-9]{4}-W[0-9]{2}|counts/[a-z]+(-[a-z]+)?_[0-9]{4}-W[0-9]{2})$'), '{}'::jsonb);
end $$;

create or replace function public.voorraad_inkoop_schrijven(p_sleutel text, p_path text, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.voorraad_inkoop_ok(p_sleutel) then
    raise exception 'geen toegang' using errcode = '28000';
  end if;
  if p_path !~ '^(catalog/(floats|altstadt)|inkoop/(floats|altstadt)|inkooplog/(floats|altstadt|onbekend)_[0-9]{4}-W[0-9]{2}|counts/(floats|altstadt)(-[a-z]+)?_[0-9]{4}-W[0-9]{2})$' then
    raise exception 'ongeldig pad %', p_path;
  end if;
  if jsonb_typeof(p_patch) <> 'object' or octet_length(p_patch::text) > 500000 then
    raise exception 'ongeldige wijziging';
  end if;
  perform set_config('kade.plek', 'inkoopronde', true);
  insert into public.voorraad_docs as d (path, data) values (p_path, p_patch)
  on conflict (path) do update set data = public.voorraad_deep_merge(d.data, p_patch);
  return jsonb_build_object('status', 'ok');
end $$;

revoke execute on function public.voorraad_inkoop_lezen(text), public.voorraad_inkoop_schrijven(text, text, jsonb) from public;
grant execute on function public.voorraad_inkoop_lezen(text), public.voorraad_inkoop_schrijven(text, text, jsonb) to anon, authenticated;
