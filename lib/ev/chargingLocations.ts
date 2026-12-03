import type { ListPrice } from './operatorTariffs'

/**
 * Colonnine elettriche: dai punti di ricarica della PUN (uno per presa
 * utilizzabile da un'auto, EVSE) alle stazioni da mostrare, cioè i punti
 * nello stesso luogo. Logica pura, usata dal server e dai test.
 */

export interface ChargingEvse {
  evseId: string
  status: string
  latitude: number
  longitude: number
}

export interface Coordinates {
  latitude: number
  longitude: number
}

export interface ChargingLocation {
  /** Chiave stabile: coordinate arrotondate a circa un metro. */
  id: string
  latitude: number
  longitude: number
  /** Linea d'aria dall'origine: serve solo a scegliere i candidati. */
  distanceMeters: number
  evseIds: string[]
  totalPoints: number
  availablePoints: number
  /** Prezzo PUN più basso tra i punti della stazione, €/kWh. */
  punPrice: number | null
  /**
   * Prezzo di listino dell'operatore più basso tra i punti senza prezzo
   * PUN (il prezzo PUN del punto vale più del listino), €/kWh.
   */
  listPrice: number | null
  /** Listino da cui viene `listPrice` (vedi operatorTariffs). */
  listTariffId: string | null
}


/** Punti che non esistono più o non ancora attivi: non si mostrano. */
const HIDDEN_STATUSES = new Set(['REMOVED', 'PLANNED'])

export function distanceMetersBetween(a: Coordinates, b: Coordinates): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180
  const deltaLatitude = toRadians(b.latitude - a.latitude)
  const deltaLongitude = toRadians(b.longitude - a.longitude)
  const h =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(deltaLongitude / 2) ** 2

  return 2 * 6_371_000 * Math.asin(Math.sqrt(h))
}

function locationKey({ latitude, longitude }: Coordinates): string {
  return `${latitude.toFixed(5)},${longitude.toFixed(5)}`
}

export function groupEvsesIntoLocations(
  evses: ChargingEvse[],
  origin: Coordinates,
  tariffs: ReadonlyMap<string, number> = new Map(),
  listPrices: ReadonlyMap<string, ListPrice> = new Map(),
): ChargingLocation[] {
  const locations = new Map<string, ChargingLocation>()

  for (const evse of evses) {
    if (HIDDEN_STATUSES.has(evse.status)) continue

    const id = locationKey(evse)
    let location = locations.get(id)

    if (!location) {
      location = {
        id,
        latitude: evse.latitude,
        longitude: evse.longitude,
        distanceMeters: distanceMetersBetween(origin, evse),
        evseIds: [],
        totalPoints: 0,
        availablePoints: 0,
        punPrice: null,
        listPrice: null,
        listTariffId: null,
      }
      locations.set(id, location)
    }

    if (location.evseIds.includes(evse.evseId)) continue

    location.evseIds.push(evse.evseId)
    location.totalPoints += 1
    if (evse.status === 'AVAILABLE') location.availablePoints += 1

    const price = tariffs.get(evse.evseId)
    if (price !== undefined && price > 0) {
      if (location.punPrice === null || price < location.punPrice) location.punPrice = price
      continue
    }

    const listPrice = listPrices.get(evse.evseId)
    if (listPrice && listPrice.pricePerKWh > 0 && (location.listPrice === null || listPrice.pricePerKWh < location.listPrice)) {
      location.listPrice = listPrice.pricePerKWh
      location.listTariffId = listPrice.tariffId
    }
  }

  return [...locations.values()].sort((a, b) => a.distanceMeters - b.distanceMeters)
}

const CONNECTOR_LABELS: Record<string, string> = {
  IEC_62196_T2_COMBO: 'CCS2',
  IEC_62196_T2: 'Tipo 2',
  CHADEMO: 'CHAdeMO',
  IEC_62196_T1_COMBO: 'CCS1',
  IEC_62196_T1: 'Tipo 1',
  IEC_62196_T3A: 'Tipo 3',
  IEC_62196_T3C: 'Tipo 3',
  TESLA_R: 'Tesla',
  TESLA_S: 'Tesla',
}

/** Ordine di presentazione: prima le prese più usate dalle auto recenti. */
const CONNECTOR_ORDER = ['CCS2', 'Tipo 2', 'CHAdeMO', 'CCS1', 'Tipo 1', 'Tipo 3', 'Tesla', 'Presa domestica']

export function getConnectorLabel(standard: string): string | null {
  if (CONNECTOR_LABELS[standard]) return CONNECTOR_LABELS[standard]
  if (standard.startsWith('DOMESTIC_')) return 'Presa domestica'
  return null
}

export function sortConnectorLabels(labels: Iterable<string>): string[] {
  return [...new Set(labels)].sort((a, b) => CONNECTOR_ORDER.indexOf(a) - CONNECTOR_ORDER.indexOf(b))
}

/** Dettagli di una stazione ricavati dai suoi punti (operatore, prese, potenza). */
export interface ChargingLocationDetails {
  operator: string | null
  address: string | null
  city: string | null
  province: string | null
  isOpen24h: boolean
  maxPowerKw: number | null
  connectors: string[]
  /** Punti in corrente continua (ricarica veloce). */
  hasDcCharging: boolean
}

export interface ChargingEvseDetailInput {
  operator: string | null
  address: string | null
  city: string | null
  province: string | null
  isOpen24h: boolean
  connectors: { standard: string; powerType: string | null; maxPowerKw: number | null }[]
}

export function summarizeLocationDetails(details: ChargingEvseDetailInput[]): ChargingLocationDetails | null {
  if (details.length === 0) return null

  const first = details.find((detail) => detail.operator || detail.address) ?? details[0]
  const connectors = details.flatMap((detail) => detail.connectors)
  const powers = connectors.flatMap((connector) => (connector.maxPowerKw === null ? [] : [connector.maxPowerKw]))

  return {
    operator: first.operator,
    address: first.address,
    city: first.city,
    province: first.province,
    isOpen24h: details.some((detail) => detail.isOpen24h),
    maxPowerKw: powers.length > 0 ? Math.max(...powers) : null,
    connectors: sortConnectorLabels(
      connectors.flatMap((connector) => getConnectorLabel(connector.standard) ?? []),
    ),
    hasDcCharging: connectors.some((connector) => connector.powerType === 'DC'),
  }
}

export type ChargingPriceSource = 'pun' | 'listino' | 'user'

/** Listino dell'operatore, per spiegare in pagina da dove viene il prezzo. */
export interface ChargingPriceList {
  name: string
  productName: string
  sourceUrl: string
  checkedOn: string
  note: string | null
}

/** Risultato della classifica restituito da /api/nearby-chargers. */
export interface RankedChargingLocation {
  id: string
  latitude: number
  longitude: number
  totalPoints: number
  availablePoints: number
  pricePerKWh: number
  priceSource: ChargingPriceSource
  punPrice: number | null
  listPrice: number | null
  priceList: ChargingPriceList | null
  routeDistanceMeters: number
  kWhPurchased: number
  travelEnergyKWh: number
  netEnergyKWh: number
  details: ChargingLocationDetails | null
}

/**
 * Stazione vicina senza nessun prezzo noto (né PUN, né listino, né quello
 * dell'utente): non si può mettere in classifica ma si mostra lo stesso,
 * con stato e distanza stradale.
 */
export interface UnpricedChargingLocation {
  id: string
  latitude: number
  longitude: number
  totalPoints: number
  availablePoints: number
  routeDistanceMeters: number
  details: ChargingLocationDetails | null
}

export interface NearbyChargersSummary {
  /** Stazioni trovate nel raggio con i filtri scelti. */
  locationsFound: number
  /** Di queste, quante hanno almeno un punto libero adesso. */
  locationsAvailable: number
  /** Quante hanno un prezzo PUN pubblicato. */
  locationsWithPunPrice: number
  /** Quante, senza prezzo PUN, hanno un prezzo di listino dell'operatore. */
  locationsWithListPrice: number
}

export interface NearbyChargersResponse {
  results: RankedChargingLocation[]
  /** Più vicine della vincitrice (o le più vicine, se non c'è classifica) ma senza prezzo. */
  unpriced: UnpricedChargingLocation[]
  summary: NearbyChargersSummary
}
