begin;

-- Salva i prezzi senza tornare indietro nel tempo.
--
-- L'import giornaliero legge prezzo_alle_8.csv, che è l'estrazione del giorno
-- prima. Quando arriveranno anche i prezzi live (docs/prezzi-live.md) il CSV
-- non deve sovrascrivere un prezzo comunicato dopo: per ogni riga il prezzo e
-- communicated_at cambiano solo se la comunicazione in arrivo non è più
-- vecchia di quella salvata. updated_at viene aggiornato sempre, perché la
-- pulizia dell'import cancella le righe che il file non ha toccato.
--
-- communicated_at segue la convenzione esistente: ora italiana del MIMIT
-- salvata senza fuso (vedi lib/mimit/parseMimitDateTime.ts).
--
-- Restituisce le righe scritte e, fra queste, quelle in cui è rimasto il
-- prezzo già salvato perché più recente.
create or replace function public.upsert_fuel_prices_if_newer(p_rows jsonb)
returns table (written integer, kept_newer integer)
language sql
security invoker
set search_path = ''
as $$
  with incoming as (
    -- Una sola riga per chiave, la più recente: ON CONFLICT non può
    -- aggiornare due volte la stessa riga nello stesso comando.
    select distinct on (r.station_id, r.fuel_type, r.is_self)
      r.station_id,
      r.fuel_type,
      r.price,
      r.is_self,
      r.communicated_at,
      coalesce(r.updated_at, now()) as updated_at
    from jsonb_to_recordset(p_rows) as r (
      station_id bigint,
      fuel_type text,
      price numeric(6,3),
      is_self boolean,
      communicated_at timestamptz,
      updated_at timestamptz
    )
    order by
      r.station_id,
      r.fuel_type,
      r.is_self,
      r.communicated_at desc nulls last
  ),
  kept as (
    -- Letta prima dell'upsert: i CTE vedono i dati com'erano all'inizio.
    select count(*)::integer as n
    from incoming i
    join public.fuel_prices fp
      on fp.station_id = i.station_id
      and fp.fuel_type = i.fuel_type
      and fp.is_self = i.is_self
    where fp.communicated_at is not null
      and (i.communicated_at is null or i.communicated_at < fp.communicated_at)
  ),
  upserted as (
    insert into public.fuel_prices as fp (
      station_id, fuel_type, price, is_self, communicated_at, updated_at
    )
    select
      station_id, fuel_type, price, is_self, communicated_at, updated_at
    from incoming
    on conflict (station_id, fuel_type, is_self) do update set
      price = case
        when fp.communicated_at is null
          or excluded.communicated_at >= fp.communicated_at
          then excluded.price
        else fp.price
      end,
      communicated_at = case
        when fp.communicated_at is null
          or excluded.communicated_at >= fp.communicated_at
          then excluded.communicated_at
        else fp.communicated_at
      end,
      updated_at = excluded.updated_at
    returning 1
  )
  select
    (select count(*)::integer from upserted),
    (select n from kept);
$$;

-- Funzione interna: richiamabile solo dal backend con la service role.
revoke all on function public.upsert_fuel_prices_if_newer(jsonb)
  from public, anon, authenticated;
grant execute on function public.upsert_fuel_prices_if_newer(jsonb)
  to service_role;

commit;
