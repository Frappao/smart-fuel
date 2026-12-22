import type { SupportedFuelType } from '../fuels/supportedFuelTypes'
import type { RankedRouteStationResult } from '../calculation/rankStationsAlongRoute'
import type { NearbyChargersResponse } from '../ev/chargingLocations'

export interface NearbyStation {
  id: number
  mimitId: number
  name: string | null
  brand: string | null
  address: string | null
  city: string | null
  province: string | null
  latitude: number
  longitude: number
  distanceMeters: number
  fuelPrice: number | null
  communicatedAt: string | null
}

export interface NearbyStationsRequest {
  latitude: number
  longitude: number
  radius: number
  limit: number
  fuelType: SupportedFuelType
  isSelf: boolean
  /**
   * Con importo e consumo il server restituisce i candidati per il calcolo,
   * scelti per litri netti massimi invece che per vicinanza.
   */
  refuelAmount?: number
  consumptionLitersPer100Km?: number
  /** Mappa prezzi: impianti distribuiti su tutta l'area invece dei più vicini. */
  spread?: boolean
}

export interface NearbyStationsResponse {
  stations: NearbyStation[]
  /** Solo con spread: true se la risposta contiene tutti gli impianti dell'area. */
  complete?: boolean
  /** Solo con spread: raggio entro cui la risposta rappresenta l'area. */
  coveredRadiusMeters?: number
}

export interface Coordinates {
  latitude: number
  longitude: number
}

export interface RouteMatrixRequest {
  origin: Coordinates
  destinations: Coordinates[]
}

export interface RouteMatrixResponse {
  routes: unknown[]
}

export interface RoutePathRequest {
  origin: Coordinates
  destination: Coordinates
}

export interface RoutePathResponse {
  distanceMeters: number
  geometry: {
    type: 'LineString'
    coordinates: [number, number][]
  }
}

export interface GeocodingResult {
  id: string
  label: string
  latitude: number
  longitude: number
}

export interface GeocodingResponse {
  results: GeocodingResult[]
}

export interface TripStationsRequest {
  origin: Coordinates
  destination: Coordinates
  refuelAmount: number
  consumptionLitersPer100Km: number
  fuelType: SupportedFuelType
  isSelf: boolean
}

export interface TripStationsResponse {
  baseRouteDistanceMeters: number
  results: RankedRouteStationResult[]
}

export class RifornioApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message)
    this.name = 'RifornioApiError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNearbyStationsResponse(
  value: unknown,
): value is NearbyStationsResponse {
  return isRecord(value) && Array.isArray(value.stations)
}

function isRouteMatrixResponse(value: unknown): value is RouteMatrixResponse {
  return isRecord(value) && Array.isArray(value.routes)
}

function isRoutePathResponse(value: unknown): value is RoutePathResponse {
  return (
    isRecord(value) &&
    typeof value.distanceMeters === 'number' &&
    Number.isFinite(value.distanceMeters) &&
    isRecord(value.geometry) &&
    value.geometry.type === 'LineString' &&
    Array.isArray(value.geometry.coordinates) &&
    value.geometry.coordinates.length >= 2 &&
    value.geometry.coordinates.every(
      (point) =>
        Array.isArray(point) &&
        typeof point[0] === 'number' &&
        Number.isFinite(point[0]) &&
        typeof point[1] === 'number' &&
        Number.isFinite(point[1]),
    )
  )
}

function isGeocodingResponse(value: unknown): value is GeocodingResponse {
  return isRecord(value) && Array.isArray(value.results)
}

function isTripStationsResponse(
  value: unknown,
): value is TripStationsResponse {
  return (
    isRecord(value) &&
    typeof value.baseRouteDistanceMeters === 'number' &&
    Number.isFinite(value.baseRouteDistanceMeters) &&
    value.baseRouteDistanceMeters >= 0 &&
    Array.isArray(value.results)
  )
}

export function buildApiUrl(path: string, baseUrl?: string): string {
  return baseUrl ? new URL(path, baseUrl).toString() : path
}

async function readResponseJson(
  response: Response,
  requestName: string,
): Promise<unknown> {
  if (!response.ok) {
    throw new RifornioApiError(
      `${requestName} failed with HTTP status ${response.status}.`,
      response.status,
    )
  }

  try {
    return await response.json()
  } catch {
    throw new Error(`${requestName} returned invalid JSON.`)
  }
}

export async function fetchNearbyStations(
  request: NearbyStationsRequest,
  baseUrl?: string,
): Promise<NearbyStationsResponse> {
  const searchParams = new URLSearchParams({
    lat: String(request.latitude),
    lng: String(request.longitude),
    radius: String(request.radius),
    limit: String(request.limit),
    fuelType: request.fuelType,
    isSelf: String(request.isSelf),
  })

  if (request.spread) {
    searchParams.set('spread', 'true')
  }

  if (request.refuelAmount !== undefined && request.consumptionLitersPer100Km !== undefined) {
    searchParams.set('refuelAmount', String(request.refuelAmount))
    searchParams.set('consumption', String(request.consumptionLitersPer100Km))
  }

  const response = await fetch(
    buildApiUrl(`/api/nearby-stations?${searchParams}`, baseUrl),
  )
  const responseBody = await readResponseJson(
    response,
    'Nearby stations request',
  )

  if (!isNearbyStationsResponse(responseBody)) {
    throw new Error('Nearby stations request returned an invalid response.')
  }

  return responseBody
}

export async function fetchRouteMatrix(
  request: RouteMatrixRequest,
  baseUrl?: string,
): Promise<RouteMatrixResponse> {
  const response = await fetch(buildApiUrl('/api/route-matrix', baseUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  const responseBody = await readResponseJson(response, 'Route matrix request')

  if (!isRouteMatrixResponse(responseBody)) {
    throw new Error('Route matrix request returned an invalid response.')
  }

  return responseBody
}

export async function fetchRoutePath(
  request: RoutePathRequest,
  baseUrl?: string,
): Promise<RoutePathResponse> {
  const response = await fetch(buildApiUrl('/api/route-path', baseUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  const responseBody = await readResponseJson(response, 'Route path request')

  if (!isRoutePathResponse(responseBody)) {
    throw new Error('Route path request returned an invalid response.')
  }

  return responseBody
}

export async function fetchGeocodingResults(
  query: string,
  baseUrl?: string,
): Promise<GeocodingResponse> {
  const response = await fetch(buildApiUrl('/api/geocode', baseUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  })
  const responseBody = await readResponseJson(response, 'Geocoding request')

  if (!isGeocodingResponse(responseBody)) {
    throw new Error('Geocoding request returned an invalid response.')
  }

  return responseBody
}

export async function fetchTripStations(
  request: TripStationsRequest,
  baseUrl?: string,
): Promise<TripStationsResponse> {
  const response = await fetch(buildApiUrl('/api/trip-stations', baseUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })

  // Il messaggio arriva così com'è all'utente, sul sito e nell'app.
  if (response.status === 429) {
    throw new RifornioApiError(
      'Hai fatto molte ricerche in poco tempo. Riprova tra un minuto.',
      response.status,
    )
  }

  const responseBody = await readResponseJson(response, 'Trip stations request')

  if (!isTripStationsResponse(responseBody)) {
    throw new Error('Trip stations request returned an invalid response.')
  }

  return responseBody
}

export interface NearbyChargersRequest {
  latitude: number
  longitude: number
  /** Euro da spendere nella ricarica. */
  chargeAmount: number
  consumptionKWhPer100Km: number
  /** Prezzo che l'utente paga con la sua carta o abbonamento, €/kWh. */
  userPricePerKWh?: number | null
  minPowerKw: 0 | 22 | 50 | 150
  connector?: 'CCS2' | 'Type2' | 'CHAdeMO' | null
  onlyAvailable: boolean
}

function isNearbyChargersResponse(value: unknown): value is NearbyChargersResponse {
  return (
    isRecord(value) &&
    Array.isArray(value.results) &&
    isRecord(value.summary) &&
    typeof value.summary.locationsFound === 'number'
  )
}

export async function fetchNearbyChargers(
  request: NearbyChargersRequest,
  baseUrl?: string,
): Promise<NearbyChargersResponse> {
  const searchParams = new URLSearchParams({
    lat: String(request.latitude),
    lng: String(request.longitude),
    amount: String(request.chargeAmount),
    consumption: String(request.consumptionKWhPer100Km),
    minPower: String(request.minPowerKw),
    onlyAvailable: String(request.onlyAvailable),
  })

  if (request.userPricePerKWh) {
    searchParams.set('price', String(request.userPricePerKWh))
  }

  if (request.connector) {
    searchParams.set('connector', request.connector)
  }

  const response = await fetch(buildApiUrl(`/api/nearby-chargers?${searchParams}`, baseUrl))
  const responseBody = await readResponseJson(response, 'Nearby chargers request')

  if (!isNearbyChargersResponse(responseBody)) {
    throw new Error('Nearby chargers request returned an invalid response.')
  }

  // Un server di una versione precedente non manda le stazioni senza prezzo.
  return { ...responseBody, unpriced: Array.isArray(responseBody.unpriced) ? responseBody.unpriced : [] }
}
