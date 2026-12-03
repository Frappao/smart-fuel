import type { ChargingLocation, ChargingPriceSource } from '../ev/chargingLocations'
import { calculateChargingConvenience } from './calculateChargingConvenience'
import { isRouteMatrixRoute } from './rankNearbyStations'

export interface ChargingSearchOptions {
  chargeAmount: number
  consumptionKWhPer100Km: number
  /** Prezzo che l'utente paga con la sua carta o abbonamento, €/kWh. */
  userPricePerKWh?: number | null
  /** Solo stazioni con almeno un punto libero adesso. */
  onlyAvailable?: boolean
}

export interface PricedChargingLocation extends ChargingLocation {
  pricePerKWh: number
  priceSource: ChargingPriceSource
}

export interface RankedChargingCandidate {
  location: PricedChargingLocation
  routeDistanceMeters: number
  kWhPurchased: number
  travelEnergyKWh: number
  netEnergyKWh: number
}

/**
 * Prezzo con cui confrontare la stazione. Il prezzo della stazione è quello
 * PUN o, se manca, il listino dell'operatore (entrambi senza abbonamento);
 * vince il più basso tra questo e quello dell'utente, che con la sua carta
 * paga lo stesso prezzo quasi ovunque. Senza nessuno la stazione non si può
 * confrontare.
 */
export function resolveChargingPrice(
  location: Pick<ChargingLocation, 'punPrice' | 'listPrice'>,
  userPricePerKWh: number | null | undefined,
): { pricePerKWh: number; priceSource: ChargingPriceSource } | null {
  const userPrice = userPricePerKWh && userPricePerKWh > 0 ? userPricePerKWh : null
  const punPrice = location.punPrice && location.punPrice > 0 ? location.punPrice : null
  const listPrice = location.listPrice && location.listPrice > 0 ? location.listPrice : null
  const stationPrice =
    punPrice !== null && (listPrice === null || punPrice <= listPrice)
      ? { pricePerKWh: punPrice, priceSource: 'pun' as const }
      : listPrice !== null
        ? { pricePerKWh: listPrice, priceSource: 'listino' as const }
        : null

  if (stationPrice && (userPrice === null || stationPrice.pricePerKWh < userPrice)) {
    return stationPrice
  }

  return userPrice === null ? null : { pricePerKWh: userPrice, priceSource: 'user' }
}

function priceLocations(
  locations: ChargingLocation[],
  { userPricePerKWh, onlyAvailable = true }: ChargingSearchOptions,
): PricedChargingLocation[] {
  return locations.flatMap((location) => {
    if (onlyAvailable && location.availablePoints === 0) return []

    const price = resolveChargingPrice(location, userPricePerKWh)
    return price ? [{ ...location, ...price }] : []
  })
}

/**
 * Candidati per il calcolo stradale (Mapbox Matrix, max 20): le stazioni con
 * il massimo teorico di kWh netti più alto, calcolato sulla linea d'aria
 * andata e ritorno (la strada non è mai più corta). Come per i distributori,
 * non le 20 più vicine.
 */
export function selectChargerCandidates(
  locations: ChargingLocation[],
  options: ChargingSearchOptions,
  limit = 20,
): PricedChargingLocation[] {
  return priceLocations(locations, options)
    .map((location) => ({
      location,
      bound: calculateChargingConvenience({
        pricePerKWh: location.pricePerKWh,
        chargeAmount: options.chargeAmount,
        travelDistanceKm: (location.distanceMeters / 1_000) * 2,
        consumptionKWhPer100Km: options.consumptionKWhPer100Km,
      }).netEnergyKWh,
    }))
    .sort((a, b) => b.bound - a.bound || a.location.distanceMeters - b.location.distanceMeters)
    .slice(0, limit)
    .map(({ location }) => location)
}

/**
 * Stazioni vicine senza nessun prezzo: non entrano in classifica ma si
 * mostrano, perché la più vicina non resti nascosta. Le più vicine in linea
 * d'aria con i filtri scelti; nessuna se l'utente ha indicato il suo prezzo
 * (allora tutte hanno un prezzo).
 */
export function selectUnpricedChargers(
  locations: ChargingLocation[],
  { userPricePerKWh, onlyAvailable = true }: Pick<ChargingSearchOptions, 'userPricePerKWh' | 'onlyAvailable'>,
  limit: number,
): ChargingLocation[] {
  return locations
    .filter((location) =>
      (!onlyAvailable || location.availablePoints > 0) &&
      resolveChargingPrice(location, userPricePerKWh) === null)
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, limit)
}

export interface UnpricedChargingCandidate {
  location: ChargingLocation
  routeDistanceMeters: number
}

/**
 * Distanze stradali delle stazioni senza prezzo, calcolate nella stessa
 * Matrix dei candidati: la loro destinationIndex parte da `indexOffset`.
 * Si tengono solo quelle più vicine della vincitrice (se c'è), dalla più
 * vicina.
 */
export function placeUnpricedChargers({
  locations,
  routes,
  indexOffset,
  maxDistanceMeters = null,
}: {
  locations: ChargingLocation[]
  routes: unknown[]
  indexOffset: number
  maxDistanceMeters?: number | null
}): UnpricedChargingCandidate[] {
  return routes
    .filter(isRouteMatrixRoute)
    .flatMap((route): UnpricedChargingCandidate[] => {
      const location = locations[route.destinationIndex - indexOffset]
      if (!location || route.destinationIndex < indexOffset) return []
      if (maxDistanceMeters !== null && route.distanceMeters >= maxDistanceMeters) return []
      return [{ location, routeDistanceMeters: route.distanceMeters }]
    })
    .sort((a, b) => a.routeDistanceMeters - b.routeDistanceMeters)
}

/**
 * Classifica finale sulla distanza stradale: i percorsi si associano ai
 * candidati per destinationIndex, andata e ritorno ≈ 2 × andata. Vince chi
 * lascia più kWh netti; a parità (al centesimo di kWh) la più vicina.
 */
export function rankNearbyChargers({
  candidates,
  routes,
  chargeAmount,
  consumptionKWhPer100Km,
  limit = 10,
}: {
  candidates: PricedChargingLocation[]
  routes: unknown[]
  chargeAmount: number
  consumptionKWhPer100Km: number
  limit?: number
}): RankedChargingCandidate[] {
  return routes
    .filter(isRouteMatrixRoute)
    .flatMap((route): RankedChargingCandidate[] => {
      const location = candidates[route.destinationIndex]
      if (!location) return []

      return [
        {
          location,
          routeDistanceMeters: route.distanceMeters,
          ...calculateChargingConvenience({
            pricePerKWh: location.pricePerKWh,
            chargeAmount,
            travelDistanceKm: (route.distanceMeters / 1_000) * 2,
            consumptionKWhPer100Km,
          }),
        },
      ]
    })
    .sort((a, b) => {
      const difference = Math.round(b.netEnergyKWh * 100) - Math.round(a.netEnergyKWh * 100)
      return difference || a.routeDistanceMeters - b.routeDistanceMeters
    })
    .slice(0, limit)
}
