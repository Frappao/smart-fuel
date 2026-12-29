import Link from 'next/link'
import { RoadSignPrice } from '../calculation/RoadSignPrice'
import { formatStationLocation, toDisplayCase } from '../../lib/stations/formatStationText'
import {
  ALTERNATIVES_RADIUS_KM,
  EXAMPLE_CONSUMPTION_L_PER_100_KM,
  EXAMPLE_REFUEL_EUROS,
  type FuelAlternatives,
  type NearbyAlternative,
} from '../../lib/stations/nearbyAlternatives'
import { MAX_PRICE_AGE_DAYS } from '../../lib/stations/outdatedPrices'

const FUEL_LABEL = { Benzina: 'Benzina self', Gasolio: 'Gasolio self' } as const

function formatOneDecimal(value: number): string {
  return value.toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

function stationName({ name, brand }: { name: string | null; brand: string | null }): string {
  // Alcuni gestori mettono come nome solo un codice ("3435").
  const readableName = name && /\p{L}/u.test(name) ? name : null
  return toDisplayCase(readableName) || toDisplayCase(brand) || 'Distributore'
}

function Summary({ cityName, data }: { cityName: string; data: FuelAlternatives }) {
  const { reference, cheaperCount, worthItCount } = data
  const start = (
    <>
      <strong>{stationName(reference)}</strong>, il più economico di {cityName} (
      <strong>
        <RoadSignPrice price={reference.price} /> €/L
      </strong>
      )
    </>
  )

  if (cheaperCount === 0) {
    return (
      <p>
        Entro {ALTERNATIVES_RADIUS_KM} km nessuno costa meno di {start}: non serve uscire dal comune.
      </p>
    )
  }

  const cheaper =
    cheaperCount === 1 ? 'un distributore costa' : `${cheaperCount} distributori costano`

  if (worthItCount === 0) {
    return (
      <p>
        Entro {ALTERNATIVES_RADIUS_KM} km {cheaper} meno di {start}, ma{' '}
        <strong>{cheaperCount === 1 ? 'non conviene andarci' : 'nessuno conviene'}</strong>: la strada costa più di
        quanto risparmi.
      </p>
    )
  }

  return (
    <p>
      Entro {ALTERNATIVES_RADIUS_KM} km {cheaper} meno di {start}.{' '}
      <strong>
        {cheaperCount === 1
          ? 'Può convenire'
          : worthItCount === 1
            ? 'Solo uno può convenire'
            : `${worthItCount} possono convenire`}
      </strong>
      , se la strada per arrivarci è abbastanza corta.
    </p>
  )
}

function AlternativeRow({ station, referencePrice }: { station: NearbyAlternative; referencePrice: number }) {
  const location = formatStationLocation(station.address, station.city)

  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-semibold text-zinc-900 dark:text-zinc-100">{stationName(station)}</p>
        {location ? <p className="text-xs text-zinc-500 dark:text-zinc-400">{location}</p> : null}
        <p className="mt-1 text-sm text-zinc-700 tabular-nums dark:text-zinc-300">
          <RoadSignPrice price={station.price} /> €/L, {formatOneDecimal((referencePrice - station.price) * 100)}{' '}
          centesimi in meno
        </p>
      </div>
      <div className="shrink-0 text-sm tabular-nums sm:text-right">
        <p
          className={
            station.canBeWorthIt
              ? 'font-semibold text-emerald-700 dark:text-emerald-400'
              : 'font-semibold text-red-700 dark:text-red-400'
          }
        >
          {station.canBeWorthIt
            ? `Conviene entro ${formatOneDecimal(station.maxRoadKm)} km di strada`
            : 'Non conviene'}
        </p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {station.canBeWorthIt
            ? `${formatOneDecimal(station.straightLineKm)} km in linea d'aria`
            : `${formatOneDecimal(station.straightLineKm)} km in linea d'aria, il limite è ${formatOneDecimal(station.maxRoadKm)} km`}
        </p>
      </div>
    </li>
  )
}

/** Distributori più economici fuori dal comune e strada massima entro cui convengono. */
export function NearbyAlternatives({ cityName, fuels }: { cityName: string; fuels: FuelAlternatives[] }) {
  if (fuels.length === 0) return null

  return (
    <section
      aria-labelledby="alternatives-title"
      className="mb-10 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/50"
    >
      <h2 id="alternatives-title" className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
        Conviene uscire da {cityName} per fare rifornimento?
      </h2>
      {fuels.map((data) => (
        <div key={data.fuelType} className="mt-5">
          <h3 className="text-xs font-semibold tracking-wider text-emerald-700 uppercase dark:text-emerald-400">
            {FUEL_LABEL[data.fuelType]}
          </h3>
          <div className="mt-2 text-sm leading-6 text-zinc-700 dark:text-zinc-300">
            <Summary cityName={cityName} data={data} />
          </div>
          {data.alternatives.length > 0 ? (
            <ul className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800">
              {data.alternatives.map((station) => (
                <AlternativeRow key={station.id} station={station} referencePrice={data.reference.price} />
              ))}
            </ul>
          ) : null}
        </div>
      ))}
      <p className="mt-4 text-xs leading-5 text-zinc-500 dark:text-zinc-400">
        Esempio con {EXAMPLE_REFUEL_EUROS} € di rifornimento e un&apos;auto da{' '}
        {formatOneDecimal(EXAMPLE_CONSUMPTION_L_PER_100_KM)} L/100 km che parte dal distributore più economico del
        comune e poi torna indietro; il limite è per la sola andata e conta carburante, gomme e manutenzione. La strada
        vera non è mai più corta della linea d&apos;aria. Esclusi i prezzi più vecchi di
        {' '}{MAX_PRICE_AGE_DAYS} giorni e quelli troppo bassi per essere attendibili.{' '}
        <Link href="/" className="font-medium text-emerald-700 underline underline-offset-4 dark:text-emerald-400">
          Calcola con la tua auto e la strada vera
        </Link>
      </p>
    </section>
  )
}
