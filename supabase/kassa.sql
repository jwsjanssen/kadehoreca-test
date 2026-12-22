-- Kassa tellen (ALTSTADT bar), december 2026. Uitvoeren na gevonden.sql;
-- voor de testomgeving:  python3 supabase/maak-test-sql.py --bestand kassa.sql
-- Nieuw soort document: 'kassa/<plek>_<JJJJ-MM>' (zie kassa.js). Verder niets nieuws: voorraad_mag laat een afdeling al
-- bij documenten die met haar eigen plek beginnen, en management bij die van zijn afdelingen.
-- De foto's van de bonnen staan als 'logfoto/<plek>_k<id>-<nr>', net als die van het logboek (niet mee met het gewone lezen).
alter table public.voorraad_docs drop constraint if exists voorraad_docs_path_check;
alter table public.voorraad_docs add constraint voorraad_docs_path_check
  check (path ~ '^(catalog|counts|temp|templog|check|checklog|haccp|haccplog|park|parklog|inkoop|inkooplog|logboek|logfoto|kamer|verkoop|derving|stage|gevonden|kassa)/[A-Za-z0-9_.-]{1,80}$');
