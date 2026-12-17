-- Dervingslogboek van de keukens (december 2026). Uitvoeren NA schema.sql;
-- voor de testomgeving:  python3 supabase/maak-test-sql.py --bestand derving.sql
-- Nieuw soort document: 'derving/<plek>_<JJJJ>-W<ww>' (zie derving.js). Verder niets nieuws: voorraad_mag laat een
-- afdeling al bij documenten die met haar eigen plek beginnen, en management bij die van zijn afdelingen.
alter table public.voorraad_docs drop constraint if exists voorraad_docs_path_check;
alter table public.voorraad_docs add constraint voorraad_docs_path_check
  check (path ~ '^(catalog|counts|temp|templog|check|checklog|haccp|haccplog|park|parklog|inkoop|inkooplog|logboek|logfoto|kamer|verkoop|derving)/[A-Za-z0-9_.-]{1,80}$');
