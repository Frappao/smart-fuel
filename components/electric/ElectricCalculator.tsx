'use client'

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { motion } from 'motion/react'

import {
  fetchNearbyChargers,
  type GeocodingResult,
} from '../../lib/api/rifornioApiClient'
import { trackEvent } from '../../lib/analytics/trackEvent'
import type {
  ChargingLocationDetails,
  NearbyChargersSummary,
  RankedChargingLocation,
  UnpricedChargingLocation,
} from '../../lib/ev/chargingLocations'
import { getCurrentPosition } from '../../lib/location/getCurrentPosition'
import { buildStationNavigationUrl } from '../../lib/navigation/navigationApps'
import { toDisplayCase } from '../../lib/stations/formatStationText'
import {
  loadChargingPreferences,
  saveChargingPreferences,
  type ChargingConnector,
  type MinPowerKw,
} from '../../lib/vehicles/chargingPreferences'
import NavigationAppPicker from '../navigation/NavigationAppPicker'
import { useNavigationApp } from '../navigation/useNavigationApp'
import AddressSearchField from '../trip/AddressSearchField'
import ChoiceGroup from '../ui/ChoiceGroup'

const kWhFormatter = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const kmFormatter = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const priceFormatter = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const powerFormatter = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 })
const timeFormatter = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' })
const checkedOnFormatter = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

const MIN_POWER_OPTIONS = [
  { value: '0', label: 'Qualsiasi' },
  { value: '22', label: 'Da 22 kW' },
  { value: '50', label: 'Da 50 kW', description: 'Veloce' },
  { value: '150', label: 'Da 150 kW', description: 'Ultraveloce' },
] as const

const CONNECTOR_OPTIONS = [
  { value: 'all', label: 'Tutte' },
  { value: 'CCS2', label: 'CCS2' },
  { value: 'Type2', label: 'Tipo 2' },
  { value: 'CHAdeMO', label: 'CHAdeMO' },
] as const

const inputClassName =
  'min-h-12 w-full min-w-0 rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-base outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-400 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-emerald-400 dark:focus:ring-emerald-500'

interface FormErrors {
  chargeAmount?: string
  consumption?: string
  userPrice?: string
}

interface ChargingSearch {
  chargeAmount: number
  consumption: number
  userPrice: number | null
  minPowerKw: MinPowerKw
  connector: ChargingConnector
  onlyAvailable: boolean
}

function subscribeToNothing() {
  return () => {}
}

function parseDecimal(value: string): number | null {
  if (value.trim() === '') return null
  const parsed = Number(value.replace(',', '.'))
  return Number.isFinite(parsed) ? parsed : null
}

interface WithDetails {
  details: ChargingLocationDetails | null
}

interface WithAvailability {
  availablePoints: number
  totalPoints: number
}

function getLocationName({ details }: WithDetails): string {
  const operator = details?.operator
  return operator ? toDisplayCase(operator.replace(/\s+(s\.?r\.?l\.?s?|s\.?p\.?a\.?)$/i, '')) : 'Colonnina di ricarica'
}

function getLocationAddress({ details }: WithDetails): string | null {
  const address = details?.address ? toDisplayCase(details.address) : null
  const city = details?.city ? toDisplayCase(details.city) : null
  return [address, city].filter(Boolean).join(', ') || null
}

function getTechnicalSummary(details: ChargingLocationDetails | null): string | null {
  if (!details) return null

  return [
    details.maxPowerKw !== null ? `fino a ${powerFormatter.format(details.maxPowerKw)} kW` : null,
    details.connectors.join(', ') || null,
    details.isOpen24h ? 'aperta 24 ore' : null,
  ]
    .filter(Boolean)
    .join(' · ') || null
}

function AvailabilityBadge({ result }: { result: WithAvailability }) {
  const isFree = result.availablePoints > 0

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
        isFree
          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
          : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
      }`}
    >
      <span aria-hidden="true" className={`size-1.5 rounded-full ${isFree ? 'bg-emerald-400' : 'bg-amber-400'}`} />
      {result.availablePoints} {result.availablePoints === 1 ? 'libero' : 'liberi'} su {result.totalPoints}
    </span>
  )
}

function PriceSourceNote({ result }: { result: RankedChargingLocation }) {
  if (result.priceSource === 'pun') {
    return <>Prezzo comunicato dall&apos;operatore alla PUN, pagando senza abbonamento.</>
  }

  const priceList = result.priceList

  if (result.priceSource === 'listino' && priceList) {
    return (
      <>
        Prezzo di listino senza abbonamento di {priceList.name} ({priceList.productName}), controllato il{' '}
        {checkedOnFormatter.format(new Date(priceList.checkedOn))} sul{' '}
        <a
          className="underline underline-offset-2 hover:text-zinc-300"
          href={priceList.sourceUrl}
          rel="noopener noreferrer"
          target="_blank"
        >
          sito dell&apos;operatore
        </a>
        .{priceList.note ? ` ${priceList.note}` : ''}
      </>
    )
  }

  const stationPrices = [result.punPrice, result.listPrice].filter((price): price is number => price !== null)

  return stationPrices.length > 0 ? (
    <>
      Il tuo prezzo: più basso di quello senza abbonamento ({priceFormatter.format(Math.min(...stationPrices))} €/kWh).
    </>
  ) : (
    <>Il tuo prezzo: l&apos;operatore non ha pubblicato una tariffa.</>
  )
}

function UnpricedChargerCard({ location }: { location: UnpricedChargingLocation }) {
  const navigationApp = useNavigationApp()
  const navigationUrl = buildStationNavigationUrl(navigationApp, location)
  const address = getLocationAddress(location)
  const technicalSummary = getTechnicalSummary(location.details)

  return (
    <article className="min-w-0 break-words rounded-2xl border border-zinc-800 bg-zinc-950/60 p-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h4 className="text-base font-bold tracking-tight text-zinc-50">{getLocationName(location)}</h4>
        <AvailabilityBadge result={location} />
      </div>
      {address ? <p className="mt-1 text-sm text-zinc-400">{address}</p> : null}
      <p className="mt-1 text-xs text-zinc-500">
        {[`${kmFormatter.format(location.routeDistanceMeters / 1_000)} km di strada`, technicalSummary]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <p className="mt-2 text-xs leading-5 text-zinc-500">
        Prezzo non pubblicato: controllalo nell&apos;app dell&apos;operatore prima di andare.
      </p>
      {navigationUrl ? (
        <a
          className="mt-3 inline-flex min-h-10 items-center rounded-lg border border-zinc-700 px-3 text-sm font-semibold text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800"
          href={navigationUrl}
          rel="noopener noreferrer"
          target="_blank"
          onClick={() =>
            trackEvent('navigation_started', {
              search_mode: 'nearby',
              navigation_app: navigationApp,
              rank: 0,
              city: location.details?.city ?? null,
              brand: location.details?.operator ?? null,
            })
          }
        >
          Apri nel navigatore
        </a>
      ) : null}
    </article>
  )
}

function UnpricedChargersList({ locations, hasRanking }: { locations: UnpricedChargingLocation[]; hasRanking: boolean }) {
  if (locations.length === 0) return null

  return (
    <section aria-label="Colonnine vicine senza prezzo" className="flex min-w-0 flex-col gap-3">
      <div>
        <h3 className="text-sm font-bold text-zinc-200">
          {hasRanking ? 'Più vicine, ma senza prezzo pubblicato' : 'Le più vicine, senza prezzo pubblicato'}
        </h3>
        <p className="mt-0.5 text-xs leading-5 text-zinc-500">
          {hasRanking
            ? 'Non posso dirti se convengono: l’operatore non ha pubblicato quanto costa ricaricare senza abbonamento.'
            : 'Senza un prezzo non posso confrontarle: se indichi quanto paghi tu al kWh le metto in classifica.'}
        </p>
      </div>
      <ul className="flex flex-col gap-3">
        {locations.map((location) => (
          <li key={location.id}>
            <UnpricedChargerCard location={location} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function ChargingResultCard({
  result,
  rank,
  winnerNetEnergy,
}: {
  result: RankedChargingLocation
  rank: number
  winnerNetEnergy: number
}) {
  const navigationApp = useNavigationApp()
  const navigationUrl = buildStationNavigationUrl(navigationApp, result)
  const name = getLocationName(result)
  const address = getLocationAddress(result)
  const travelKm = (result.routeDistanceMeters / 1_000) * 2
  const isWinner = rank === 1
  const technicalSummary = getTechnicalSummary(result.details)

  return (
    <article
      aria-label={isWinner ? 'Colonnina più conveniente' : `Colonnina ${rank} in classifica`}
      className={`min-w-0 break-words rounded-2xl border p-4 sm:p-5 ${
        isWinner ? 'border-emerald-500/40 bg-zinc-950' : 'border-zinc-800 bg-zinc-950/60'
      }`}
    >
      {isWinner ? (
        <p className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-400" />
          Conviene qui
        </p>
      ) : (
        <p className="text-xs font-semibold text-zinc-500">{rank}°</p>
      )}
      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
        <h3 className={`font-bold tracking-tight text-zinc-50 ${isWinner ? 'text-xl sm:text-2xl' : 'text-base'}`}>{name}</h3>
        <AvailabilityBadge result={result} />
      </div>
      {address ? <p className="mt-1 text-sm text-zinc-400">{address}</p> : null}
      {technicalSummary ? <p className="mt-1 text-xs text-zinc-500">{technicalSummary}</p> : null}

      <dl className="mt-3.5 grid grid-cols-3 gap-2 text-left">
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5">
          <dt className="text-[11px] font-medium text-zinc-400">Prezzo</dt>
          <dd className="mt-0.5 text-sm font-bold text-zinc-100 tabular-nums">
            {priceFormatter.format(result.pricePerKWh)} <span className="text-[11px] font-normal text-zinc-400">€/kWh</span>
          </dd>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5">
          <dt className="text-[11px] font-medium text-zinc-400">Strada A/R</dt>
          <dd className="mt-0.5 text-sm font-bold text-zinc-100 tabular-nums">
            {kmFormatter.format(travelKm)} <span className="text-[11px] font-normal text-zinc-400">km</span>
          </dd>
        </div>
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-2.5">
          <dt className="text-[11px] font-bold text-emerald-300">kWh netti</dt>
          <dd className="mt-0.5 text-sm font-extrabold text-emerald-300 tabular-nums">
            {kWhFormatter.format(result.netEnergyKWh)} <span className="text-[11px] font-normal text-emerald-300/80">kWh</span>
          </dd>
        </div>
      </dl>

      {!isWinner && winnerNetEnergy > result.netEnergyKWh ? (
        <p className="mt-2 text-xs text-zinc-500 tabular-nums">
          {kWhFormatter.format(winnerNetEnergy - result.netEnergyKWh)} kWh netti in meno della prima
        </p>
      ) : null}

      <p className="mt-2 text-xs leading-5 text-zinc-500">
        Compri {kWhFormatter.format(result.kWhPurchased)} kWh e ne consumi {kWhFormatter.format(result.travelEnergyKWh)} per andare e tornare.{' '}
        <PriceSourceNote result={result} />
      </p>

      {isWinner ? <NavigationAppPicker className="mt-4" /> : null}

      {navigationUrl ? (
        <a
          className={
            isWinner
              ? 'mt-2 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-emerald-400 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300'
              : 'mt-3 inline-flex min-h-10 items-center rounded-lg border border-zinc-700 px-3 text-sm font-semibold text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800'
          }
          href={navigationUrl}
          rel="noopener noreferrer"
          target="_blank"
          onClick={() =>
            trackEvent('navigation_started', {
              search_mode: 'nearby',
              navigation_app: navigationApp,
              rank,
              city: result.details?.city ?? null,
              brand: result.details?.operator ?? null,
            })
          }
        >
          {isWinner ? 'Portami qui' : 'Apri nel navigatore'}
        </a>
      ) : null}
    </article>
  )
}

function getEmptyMessage(summary: NearbyChargersSummary, search: ChargingSearch): string {
  if (summary.locationsFound === 0) {
    return 'Non ho trovato colonnine entro 10 km con questi filtri. Prova con una potenza minima più bassa o un’altra presa.'
  }

  if (search.onlyAvailable && summary.locationsAvailable === 0) {
    return `Ho trovato ${summary.locationsFound} stazioni di ricarica, ma in questo momento nessuna ha un punto libero.`
  }

  if (search.userPrice === null) {
    const pricedCount = summary.locationsWithPunPrice + summary.locationsWithListPrice
    const priced =
      pricedCount === 0
        ? 'nessuna ha un prezzo pubblicato'
        : `solo ${pricedCount} hanno un prezzo pubblicato e nessuna di queste è libera adesso`
    return `Ho trovato ${summary.locationsFound} stazioni di ricarica, ma ${priced}. Indica quanto paghi tu al kWh per confrontarle tutte.`
  }

  return 'Non riesco a calcolare le distanze stradali verso le colonnine trovate. Riprova tra poco.'
}

export default function ElectricCalculator() {
  const [chargeAmount, setChargeAmount] = useState('20')
  const [consumption, setConsumption] = useState('')
  const [userPrice, setUserPrice] = useState('')
  const [minPowerKw, setMinPowerKw] = useState<MinPowerKw>(0)
  const [connector, setConnector] = useState<ChargingConnector>('all')
  const [onlyAvailable, setOnlyAvailable] = useState(true)
  const [errors, setErrors] = useState<FormErrors>({})
  const [hasRestored, setHasRestored] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [results, setResults] = useState<RankedChargingLocation[]>([])
  const [unpriced, setUnpriced] = useState<UnpricedChargingLocation[]>([])
  const [summary, setSummary] = useState<NearbyChargersSummary | null>(null)
  const [lastSearch, setLastSearch] = useState<ChargingSearch | null>(null)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const [manualOrigin, setManualOrigin] = useState<GeocodingResult | null>(null)
  const [isPositionUnavailable, setIsPositionUnavailable] = useState(false)
  const inFlight = useRef(false)
  const priceRef = useRef<HTMLInputElement>(null)
  const isHydrated = useSyncExternalStore(subscribeToNothing, () => true, () => false)

  // Ultimi valori usati su questo dispositivo, dopo l'idratazione.
  if (isHydrated && !hasRestored) {
    setHasRestored(true)
    const stored = loadChargingPreferences()
    if (stored) {
      if (stored.chargeAmount !== undefined) setChargeAmount(stored.chargeAmount)
      if (stored.consumption !== undefined) setConsumption(stored.consumption)
      if (stored.userPrice !== undefined) setUserPrice(stored.userPrice)
      if (stored.minPowerKw !== undefined) setMinPowerKw(stored.minPowerKw)
      if (stored.connector !== undefined) setConnector(stored.connector)
      if (stored.onlyAvailable !== undefined) setOnlyAvailable(stored.onlyAvailable)
    }
  }

  useEffect(() => {
    if (!hasRestored) return
    saveChargingPreferences({ chargeAmount, consumption, userPrice, minPowerKw, connector, onlyAvailable })
  }, [hasRestored, chargeAmount, consumption, userPrice, minPowerKw, connector, onlyAvailable])

  async function runSearch(search: ChargingSearch, origin: GeocodingResult | null = manualOrigin) {
    if (inFlight.current) return
    inFlight.current = true
    setIsLoading(true)
    setError(null)
    setResults([])
    setUnpriced([])
    setSummary(null)
    setLastSearch(search)

    try {
      let position: { latitude: number; longitude: number }

      if (origin) {
        position = { latitude: origin.latitude, longitude: origin.longitude }
      } else {
        try {
          position = await getCurrentPosition()
        } catch (positionError) {
          setIsPositionUnavailable(true)
          throw positionError
        }
        setIsPositionUnavailable(false)
      }

      let response
      try {
        response = await fetchNearbyChargers({
          latitude: position.latitude,
          longitude: position.longitude,
          chargeAmount: search.chargeAmount,
          consumptionKWhPer100Km: search.consumption,
          userPricePerKWh: search.userPrice,
          minPowerKw: search.minPowerKw,
          connector: search.connector === 'all' ? null : search.connector,
          onlyAvailable: search.onlyAvailable,
        })
      } catch {
        throw new Error('Non riesco a cercare le colonnine in questo momento. Riprova tra poco.')
      }

      setResults(response.results)
      setUnpriced(response.unpriced)
      setSummary(response.summary)
      setUpdatedAt(new Date())
      trackEvent('search_performed', {
        search_mode: 'nearby',
        fuel_type: 'Elettrico',
        service: 'non_applicabile',
        results_count: response.results.length,
        city: response.results[0]?.details?.city ?? null,
      })
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : 'Non è stato possibile cercare le colonnine.')
    } finally {
      inFlight.current = false
      setIsLoading(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const amount = parseDecimal(chargeAmount)
    const consumptionValue = parseDecimal(consumption)
    const priceValue = parseDecimal(userPrice)
    const nextErrors: FormErrors = {}

    if (amount === null || amount <= 0 || amount > 500) nextErrors.chargeAmount = 'Inserisci un importo tra 1 e 500 euro.'
    if (consumptionValue === null || consumptionValue < 5 || consumptionValue > 50) {
      nextErrors.consumption = 'Inserisci un consumo tra 5 e 50 kWh/100 km (di solito 14-22).'
    }
    if (userPrice.trim() !== '' && (priceValue === null || priceValue < 0.05 || priceValue > 2)) {
      nextErrors.userPrice = 'Inserisci un prezzo tra 0,05 e 2 €/kWh, oppure lascia vuoto.'
    }

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    void runSearch({
      chargeAmount: amount as number,
      consumption: consumptionValue as number,
      userPrice: priceValue,
      minPowerKw,
      connector,
      onlyAvailable,
    })
  }

  const winner = results[0]

  return (
    <section className="flex min-w-0 flex-col gap-6 sm:gap-8">
      <form
        className="flex w-full flex-col gap-5 sm:rounded-2xl sm:border sm:border-zinc-200 sm:bg-white sm:p-6 sm:shadow-xs sm:dark:border-zinc-800 sm:dark:bg-zinc-950"
        aria-busy={isLoading}
        noValidate
        onSubmit={handleSubmit}
      >
        <div className="sr-only sm:not-sr-only sm:border-b sm:border-zinc-100 sm:pb-3 sm:dark:border-zinc-800/60">
          <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">La tua ricarica</h2>
        </div>

        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1.5">
            <label className="text-sm font-medium text-zinc-800 dark:text-zinc-200" htmlFor="charge-amount">
              Quanto vuoi spendere, in euro
            </label>
            <input
              id="charge-amount"
              className={inputClassName}
              disabled={isLoading}
              inputMode="decimal"
              type="number"
              min="1"
              step="1"
              value={chargeAmount}
              aria-invalid={Boolean(errors.chargeAmount)}
              aria-describedby={errors.chargeAmount ? 'charge-amount-error' : undefined}
              onChange={(event) => {
                setChargeAmount(event.target.value)
                setErrors((previous) => ({ ...previous, chargeAmount: undefined }))
              }}
            />
            {errors.chargeAmount ? (
              <p className="text-xs text-red-700 dark:text-red-300" id="charge-amount-error" role="alert">{errors.chargeAmount}</p>
            ) : null}
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <label className="text-sm font-medium text-zinc-800 dark:text-zinc-200" htmlFor="ev-consumption">
              Consumo medio in kWh/100 km
            </label>
            <input
              id="ev-consumption"
              className={inputClassName}
              disabled={isLoading}
              inputMode="decimal"
              placeholder="Es. 17"
              type="number"
              min="5"
              step="0.1"
              value={consumption}
              aria-invalid={Boolean(errors.consumption)}
              aria-describedby={errors.consumption ? 'ev-consumption-help ev-consumption-error' : 'ev-consumption-help'}
              onChange={(event) => {
                setConsumption(event.target.value)
                setErrors((previous) => ({ ...previous, consumption: undefined }))
              }}
            />
            <p id="ev-consumption-help" className="text-xs text-zinc-500 dark:text-zinc-400">
              Lo trovi nel computer di bordo.
            </p>
            {errors.consumption ? (
              <p className="text-xs text-red-700 dark:text-red-300" id="ev-consumption-error" role="alert">{errors.consumption}</p>
            ) : null}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <label className="text-sm font-medium text-zinc-800 dark:text-zinc-200" htmlFor="ev-user-price">
            Quanto paghi tu al kWh <span className="font-normal text-zinc-500">(facoltativo)</span>
          </label>
          <input
            id="ev-user-price"
            ref={priceRef}
            className={inputClassName}
            disabled={isLoading}
            inputMode="decimal"
            placeholder="Es. 0,59"
            type="text"
            value={userPrice}
            aria-invalid={Boolean(errors.userPrice)}
            aria-describedby={errors.userPrice ? 'ev-user-price-help ev-user-price-error' : 'ev-user-price-help'}
            onChange={(event) => {
              setUserPrice(event.target.value)
              setErrors((previous) => ({ ...previous, userPrice: undefined }))
            }}
          />
          <p id="ev-user-price-help" className="text-xs leading-5 text-zinc-500 dark:text-zinc-400">
            Il prezzo della tua carta o del tuo abbonamento. Senza, confronto le colonnine con un prezzo pubblicato
            sulla piattaforma nazionale (PUN) o nel listino dei principali operatori.
          </p>
          {errors.userPrice ? (
            <p className="text-xs text-red-700 dark:text-red-300" id="ev-user-price-error" role="alert">{errors.userPrice}</p>
          ) : null}
        </div>

        <ChoiceGroup
          label="Potenza minima"
          value={String(minPowerKw) as (typeof MIN_POWER_OPTIONS)[number]['value']}
          disabled={isLoading}
          onChange={(value) => setMinPowerKw(Number(value) as MinPowerKw)}
          options={MIN_POWER_OPTIONS}
        />

        <ChoiceGroup
          label="Presa"
          value={connector}
          disabled={isLoading}
          onChange={setConnector}
          options={CONNECTOR_OPTIONS}
        />

        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-zinc-800 dark:text-zinc-200">
          <input
            className="size-5 accent-emerald-500"
            type="checkbox"
            checked={onlyAvailable}
            disabled={isLoading}
            onChange={(event) => setOnlyAvailable(event.target.checked)}
          />
          Solo colonnine con un punto libero adesso
        </label>

        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          La posizione serve a trovare le colonnine vicine e viene richiesta quando avvii la ricerca.
        </p>

        <button
          type="submit"
          disabled={isLoading}
          className="min-h-12 w-full rounded-xl bg-emerald-600 px-5 py-3 text-base font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:cursor-wait disabled:opacity-60 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
        >
          {isLoading ? 'Cerco le colonnine…' : 'Trova la colonnina che conviene'}
        </button>
      </form>

      {isLoading ? (
        <p
          aria-live="polite"
          className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm font-medium text-emerald-900 dark:border-emerald-800/80 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          Sto leggendo lo stato delle colonnine in tempo reale…
        </p>
      ) : null}

      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200" role="alert">
          {error}
        </p>
      ) : null}

      {isPositionUnavailable || manualOrigin ? (
        <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 sm:p-5">
          {manualOrigin ? (
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 text-sm text-zinc-300">
                <span className="text-zinc-400">Partenza: </span>
                <span className="font-semibold text-zinc-100">{manualOrigin.label}</span>
              </p>
              <button
                type="button"
                disabled={isLoading}
                className="inline-flex min-h-10 items-center rounded-lg border border-zinc-700 px-3 text-sm font-semibold text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800 disabled:opacity-60"
                onClick={() => {
                  setManualOrigin(null)
                  setIsPositionUnavailable(false)
                  setError(null)
                }}
              >
                Usa la mia posizione
              </button>
            </div>
          ) : (
            <p className="text-sm font-semibold text-zinc-100">Oppure parti da un indirizzo</p>
          )}
          <AddressSearchField
            disabled={isLoading}
            id="ev-origin"
            label={manualOrigin ? 'Cambia indirizzo di partenza' : 'Indirizzo o città'}
            onSelect={(result) => {
              if (!result) return
              setManualOrigin(result)
              if (lastSearch) void runSearch(lastSearch, result)
            }}
          />
        </div>
      ) : null}

      {!isLoading && !error && summary && lastSearch && results.length === 0 ? (
        <div className="flex flex-col gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm leading-6 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
          <p>{getEmptyMessage(summary, lastSearch)}</p>
          {lastSearch.userPrice === null ? (
            <button
              type="button"
              className="self-start rounded-lg border border-zinc-700 px-3 py-2 text-sm font-semibold text-zinc-200 transition hover:bg-zinc-800"
              onClick={() => priceRef.current?.focus()}
            >
              Inserisci il tuo prezzo
            </button>
          ) : null}
        </div>
      ) : null}

      {!isLoading && !error && results.length === 0 ? (
        <UnpricedChargersList locations={unpriced} hasRanking={false} />
      ) : null}

      {winner && summary ? (
        <motion.section
          aria-label="Risultato della ricerca colonnine"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', damping: 25, stiffness: 280 }}
          className="flex min-w-0 flex-col gap-3"
        >
          <ChargingResultCard result={winner} rank={1} winnerNetEnergy={winner.netEnergyKWh} />
          {results.length > 1 ? (
            <details className="group rounded-xl border border-zinc-800/80 bg-zinc-950/40 px-3 py-2.5 text-sm">
              <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-zinc-300 select-none hover:text-zinc-100">
                <span>Vedi le altre {results.length - 1} in classifica</span>
                <span aria-hidden="true" className="text-[10px] text-zinc-400 transition-transform group-open:rotate-180">▾</span>
              </summary>
              <ol className="mt-3 flex flex-col gap-3" start={2}>
                {results.slice(1).map((result, index) => (
                  <li key={result.id}>
                    <ChargingResultCard result={result} rank={index + 2} winnerNetEnergy={winner.netEnergyKWh} />
                  </li>
                ))}
              </ol>
            </details>
          ) : null}
          <UnpricedChargersList locations={unpriced} hasRanking />
          <p className="text-xs leading-5 text-zinc-500">
            {summary.locationsFound} stazioni entro 10 km, {summary.locationsAvailable} con un punto libero
            {updatedAt ? `, stato letto alle ${timeFormatter.format(updatedAt)}` : ''}. Dati della Piattaforma Unica
            Nazionale dei punti di ricarica (PUN) e listini senza abbonamento pubblicati dagli operatori; distanze
            sulla strada.
          </p>
        </motion.section>
      ) : null}
    </section>
  )
}
