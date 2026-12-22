import type { NearbyStation } from '../api/rifornioApiClient'
import { toDisplayCase } from '../stations/formatStationText'
import { calculateConvenience } from './calculateConvenience'

export interface PricedNearbyStation extends NearbyStation {
  fuelPrice: number
}

export interface RouteMatrixRoute {
  destinationIndex: number
  distanceMeters: number
}

export interface RankedStationResult {
  station: PricedNearbyStation
  routeDistanceMeters: number
  litersPurchased: number
  travelFuelLiters: number
  /** Usura dell'auto (gomme e manutenzione) per andata e ritorno, in euro. */
  usageCostEuros: number
  usageCostLiters: number
  netFuelLiters: number
}

interface RankNearbyStationsInput {
  candidates: PricedNearbyStation[]
  routes: unknown[]
  refuelAmount: number
  consumptionLitersPer100Km: number
  limit?: number
}

export function isRouteMatrixRoute(value: unknown): value is RouteMatrixRoute {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  return (
    'destinationIndex' in value &&
    typeof value.destinationIndex === 'number' &&
    Number.isInteger(value.destinationIndex) &&
    value.destinationIndex >= 0 &&
    'distanceMeters' in value &&
    typeof value.distanceMeters === 'number' &&
    Number.isFinite(value.distanceMeters) &&
    value.distanceMeters >= 0
  )
}

export function isValidCandidate(
  station: NearbyStation,
): station is PricedNearbyStation {
  return (
    typeof station.latitude === 'number' &&
    Number.isFinite(station.latitude) &&
    station.latitude >= -90 &&
    station.latitude <= 90 &&
    typeof station.longitude === 'number' &&
    Number.isFinite(station.longitude) &&
    station.longitude >= -180 &&
    station.longitude <= 180 &&
    typeof station.fuelPrice === 'number' &&
    Number.isFinite(station.fuelPrice) &&
    station.fuelPrice > 0
  )
}

export function selectNearbyCandidates(
  stations: NearbyStation[],
  limit = 20,
): PricedNearbyStation[] {
  return stations.filter(isValidCandidate).slice(0, limit)
}

export interface SelectCandidatesByNetFuelInput {
  refuelAmount: number
  consumptionLitersPer100Km: number
  limit?: number
}

/**
 * Litri netti massimi che un distributore può dare: la strada non è mai più
 * corta della linea d'aria, quindi con la distanza PostGIS (andata e
 * ritorno) i litri netti veri, carburante del viaggio e usura compresi,
 * sono sempre uguali o minori.
 */
export function getNetFuelUpperBound(
  station: PricedNearbyStation,
  { refuelAmount, consumptionLitersPer100Km }: Omit<SelectCandidatesByNetFuelInput, 'limit'>,
): number {
  return calculateConvenience({
    pricePerLiter: station.fuelPrice,
    refuelAmount,
    travelDistanceKm: (Math.max(0, station.distanceMeters) / 1000) * 2,
    consumptionLitersPer100Km,
  }).netFuelLiters
}

/**
 * Candidati da mandare al calcolo stradale (Mapbox Matrix, max 20): i
 * distributori con il massimo teorico di litri netti più alto, non i più
 * vicini. Nelle città dense i 20 più vicini stanno in un chilometro e un
 * distributore molto più economico poco più in là resterebbe escluso. La
 * classifica finale resta quella di rankNearbyStations sulla distanza
 * stradale; a parità, prima il più vicino.
 */
export function selectCandidatesByNetFuel(
  stations: NearbyStation[],
  { refuelAmount, consumptionLitersPer100Km, limit = 20 }: SelectCandidatesByNetFuelInput,
): PricedNearbyStation[] {
  return stations
    .filter(isValidCandidate)
    .map((station) => ({
      station,
      bound: getNetFuelUpperBound(station, { refuelAmount, consumptionLitersPer100Km }),
    }))
    .sort((a, b) => b.bound - a.bound || a.station.distanceMeters - b.station.distanceMeters)
    .slice(0, limit)
    .map(({ station }) => station)
}

function getDescriptiveLabel(value: string | null): string | null {
  const normalizedValue = value?.trim()

  if (!normalizedValue || /^[\d\s]+$/.test(normalizedValue)) {
    return null
  }

  return toDisplayCase(normalizedValue)
}

export function getStationDisplayName(
  station: Pick<NearbyStation, 'name' | 'brand' | 'city'>,
): string {
  const name = getDescriptiveLabel(station.name)

  if (name) {
    return name
  }

  const brand = getDescriptiveLabel(station.brand)

  if (brand) {
    return brand
  }

  const city = getDescriptiveLabel(station.city)

  return city ? `Distributore a ${city}` : 'Distributore'
}

export function rankNearbyStations({
  candidates,
  routes,
  refuelAmount,
  consumptionLitersPer100Km,
  limit = 10,
}: RankNearbyStationsInput): RankedStationResult[] {
  return routes
    .filter(isRouteMatrixRoute)
    .flatMap((route): RankedStationResult[] => {
      const station = candidates[route.destinationIndex]

      if (!station) {
        return []
      }

      // Google Routes returns the estimated one-way driving distance. For
      // this MVP, the round trip is approximated by doubling that distance.
      const travelDistanceKm = (route.distanceMeters / 1_000) * 2
      const convenience = calculateConvenience({
        pricePerLiter: station.fuelPrice,
        refuelAmount,
        travelDistanceKm,
        consumptionLitersPer100Km,
      })

      return [
        {
          station,
          routeDistanceMeters: route.distanceMeters,
          ...convenience,
        },
      ]
    })
    .sort(
      (first, second) =>
        second.netFuelLiters - first.netFuelLiters ||
        first.routeDistanceMeters - second.routeDistanceMeters,
    )
    .slice(0, limit)
}

/** Litri netti contando solo il carburante, senza l'usura dell'auto. */
export function getFuelOnlyNetLiters(
  result: Pick<RankedStationResult, 'netFuelLiters' | 'usageCostLiters'>,
): number {
  return result.netFuelLiters + result.usageCostLiters
}

export interface FartherStationNotWorthIt {
  result: RankedStationResult
  /** Km in più andata e ritorno rispetto al vincitore. */
  extraRoundTripKm: number
  /** Litri di carburante in più che darebbe, senza contare l'usura. */
  fuelGainLiters: number
  /** Gomme e manutenzione in più per la strada in più, in euro. */
  extraUsageCostEuros: number
}

/**
 * Il distributore più lontano che avrebbe vinto contando solo il carburante
 * e perde per l'usura della strada in più (es. 0,05 L in più per 46 km):
 * serve a spiegare perché non è lui il consigliato. null se non c'è.
 */
export function findFartherStationNotWorthIt(
  results: RankedStationResult[],
  minimumFuelGainLiters = 0.005,
): FartherStationNotWorthIt | null {
  const [winner, ...others] = results

  if (!winner) {
    return null
  }

  const winnerFuelOnly = getFuelOnlyNetLiters(winner)
  let best: RankedStationResult | null = null

  for (const result of others) {
    if (
      result.routeDistanceMeters > winner.routeDistanceMeters &&
      getFuelOnlyNetLiters(result) - winnerFuelOnly >= minimumFuelGainLiters &&
      (!best || getFuelOnlyNetLiters(result) > getFuelOnlyNetLiters(best))
    ) {
      best = result
    }
  }

  if (!best) {
    return null
  }

  return {
    result: best,
    extraRoundTripKm: ((best.routeDistanceMeters - winner.routeDistanceMeters) / 1_000) * 2,
    fuelGainLiters: getFuelOnlyNetLiters(best) - winnerFuelOnly,
    extraUsageCostEuros: best.usageCostEuros - winner.usageCostEuros,
  }
}
