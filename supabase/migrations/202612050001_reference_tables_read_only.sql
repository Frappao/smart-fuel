begin;

-- stations e fuel_prices sono tabelle di riferimento: le scrive solo
-- l'import MIMIT come service_role (che ignora RLS e questi grant).
--
-- In produzione (verificato il 5/12/2026) anon e authenticated avevano
-- ancora i grant predefiniti di Supabase: INSERT, UPDATE, DELETE, TRUNCATE,
-- REFERENCES e TRIGGER. Le scritture via API erano bloccate solo da RLS
-- (attiva, senza policy), ma TRUNCATE non passa da RLS. Togliamo i grant
-- di scrittura e lasciamo SELECT: senza policy RLS continua comunque a non
-- restituire righe ai client, il sito legge queste tabelle solo dal server.

alter table public.stations enable row level security;
alter table public.fuel_prices enable row level security;

revoke insert, update, delete, truncate, references, trigger
  on public.stations from public, anon, authenticated;
revoke insert, update, delete, truncate, references, trigger
  on public.fuel_prices from public, anon, authenticated;

commit;
