-- Gevonden voorwerpen (receptie FLOATS), 9 december 2026. Uitvoeren na stage-dossiers.sql;
-- voor de testomgeving:  python3 supabase/maak-test-sql.py --bestand gevonden.sql
-- Nieuw soort document: 'gevonden/<plek>_<JJJJ-MM>' (zie gevonden.js). Verder niets nieuws: voorraad_mag laat een
-- afdeling al bij documenten die met haar eigen plek beginnen, en management bij die van zijn afdelingen.
-- De foto's staan als 'logfoto/<plek>_g<id>-<nr>', net als die van het logboek (niet mee met het gewone lezen).
alter table public.voorraad_docs drop constraint if exists voorraad_docs_path_check;
alter table public.voorraad_docs add constraint voorraad_docs_path_check
  check (path ~ '^(catalog|counts|temp|templog|check|checklog|haccp|haccplog|park|parklog|inkoop|inkooplog|logboek|logfoto|kamer|verkoop|derving|stage|gevonden)/[A-Za-z0-9_.-]{1,80}$');
