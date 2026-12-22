-- Turven (ALTSTADT bar), december 2026. Uitvoeren na kassa.sql;
-- voor de testomgeving:  python3 supabase/maak-test-sql.py --bestand turf.sql
-- Nieuw soort document: 'turf/<plek>_kaart' en 'turf/<plek>_<JJJJ-MM-DD>_<apparaat>' (zie turf.js). voorraad_mag laat een afdeling al
-- bij documenten die met haar eigen plek beginnen, en management bij die van zijn afdelingen.
alter table public.voorraad_docs drop constraint if exists voorraad_docs_path_check;
alter table public.voorraad_docs add constraint voorraad_docs_path_check
  check (path ~ '^(catalog|counts|temp|templog|check|checklog|haccp|haccplog|park|parklog|inkoop|inkooplog|logboek|logfoto|kamer|verkoop|derving|stage|gevonden|kassa|turf)/[A-Za-z0-9_.-]{1,80}$');

-- Alleen management zet de producten klaar (turf/<plek>_kaart); een afdeling mag ze wel lezen (Jan Willem, 17 december 2026).
-- voorraad_mag geldt voor lezen én schrijven, dus de regel staat in voorraad_logcheck (alleen bij schrijven en bijwerken).
do $$ declare d text; a text := 'if p_plek = ''management'' or p_plek like ''mgmt-%'' then return true; end if;';
begin
  d := pg_get_functiondef('public.voorraad_logcheck'::regproc);
  if position(a in d) = 0 then raise exception 'anker niet gevonden'; end if;
  if position('_kaart' in d) = 0 then
    d := replace(d, a, a || E'\n  /* turven: alleen management zet de producten klaar (Jan Willem, 17 december 2026) */\n  if split_part(p_path, ''/'', 1) = ''turf'' and split_part(p_path, ''/'', 2) like ''%\\_kaart'' then return false; end if;');
    execute d;
  end if;
end $$;
