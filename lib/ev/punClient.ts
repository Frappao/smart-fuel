import 'server-only'

import { createHash, createHmac } from 'node:crypto'

/**
 * Client della PUN (Piattaforma Unica Nazionale dei punti di ricarica, GSE
 * per il Ministero dell'Ambiente). Non c'è un'API documentata: è quella che
 * usa la mappa pubblica di piattaformaunicanazionale.it, firmata con le
 * credenziali ospite di Cognito che il portale ottiene per ogni visitatore
 * (valori pubblici in https://www.piattaformaunicanazionale.it/config.json).
 * Verificata il 3/12/2026, risponde anche da AWS eu-central-1 (Vercel fra1).
 * Se il portale cambia configurazione, aggiornare le costanti qui sotto.
 */
const PUN_REGION = 'eu-south-1'
const PUN_IDENTITY_POOL_ID = 'eu-south-1:e3b2ab05-2046-43dd-8ed0-c0f14c69d507'
const PUN_API_HOST = 'api.pun.piattaformaunicanazionale.it'
const COGNITO_URL = `https://cognito-identity.${PUN_REGION}.amazonaws.com/`
const REQUEST_TIMEOUT_MS = 15_000
/** Credenziali rinnovate qualche minuto prima della scadenza (circa un'ora). */
const CREDENTIALS_REFRESH_MARGIN_MS = 5 * 60_000
/** Massimo di colonnine per pagina accettato dalla ricerca (lo usa il portale). */
export const PUN_SEARCH_PAGE_SIZE = 12_000
/** Massimo di colonnine per una richiesta di dettaglio (lo usa il portale). */
export const PUN_GROUP_MAX_IDS = 100

interface GuestCredentials {
  accessKeyId: string
  secretKey: string
  sessionToken: string
  expiresAt: number
}

/** Stati OCPI di un punto di ricarica come li restituisce la PUN. */
export type PunEvseStatus =
  | 'AVAILABLE'
  | 'CHARGING'
  | 'BLOCKED'
  | 'RESERVED'
  | 'OUTOFORDER'
  | 'INOPERATIVE'
  | 'PLANNED'
  | 'REMOVED'
  | 'UNKNOWN'

export interface PunSearchEvse {
  evseId: string
  status: string
  latitude: number
  longitude: number
}

export type PunConnectorCategory = 'CCS2' | 'Type2' | 'CHAdeMO'

export interface PunSearchParams {
  latitude: number
  longitude: number
  rangeKm: number
  /** Potenza minima del punto in kW. */
  minPowerKw?: number
  /** Fascia di potenza massima del punto in kW, estremi inclusi (sostituisce minPowerKw). */
  powerRangeKw?: { min: number; max: number }
  connector?: PunConnectorCategory
  /** Fascia di prezzo dell'energia in €/kWh (solo punti con tariffa pubblicata). */
  tariffRange?: { min: number; max: number }
}

export interface PunConnector {
  standard: string
  powerType: string | null
  maxPowerKw: number | null
}

export interface PunEvseDetail {
  evseId: string
  status: string
  operator: string | null
  address: string | null
  city: string | null
  province: string | null
  postalCode: string | null
  latitude: number
  longitude: number
  locationId: string | null
  isOpen24h: boolean
  connectors: PunConnector[]
}

let cachedCredentials: GuestCredentials | null = null
let credentialsRequest: Promise<GuestCredentials> | null = null

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), cache: 'no-store' })
}

async function callCognito(target: string, body: Record<string, unknown>): Promise<unknown> {
  const response = await fetchWithTimeout(COGNITO_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-amz-json-1.1',
      'X-Amz-Target': `AWSCognitoIdentityService.${target}`,
    },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    throw new Error(`PUN guest identity request failed with HTTP status ${response.status}.`)
  }

  return response.json()
}

async function requestGuestCredentials(): Promise<GuestCredentials> {
  const identity = await callCognito('GetId', { IdentityPoolId: PUN_IDENTITY_POOL_ID })
  const identityId = isRecord(identity) ? asString(identity.IdentityId) : null

  if (!identityId) {
    throw new Error('PUN guest identity response is invalid.')
  }

  const result = await callCognito('GetCredentialsForIdentity', { IdentityId: identityId })
  const credentials = isRecord(result) && isRecord(result.Credentials) ? result.Credentials : null
  const accessKeyId = credentials ? asString(credentials.AccessKeyId) : null
  const secretKey = credentials ? asString(credentials.SecretKey) : null
  const sessionToken = credentials ? asString(credentials.SessionToken) : null
  // Expiration arriva in secondi dall'epoch.
  const expiration = credentials ? asFiniteNumber(credentials.Expiration) : null

  if (!accessKeyId || !secretKey || !sessionToken) {
    throw new Error('PUN guest credentials response is invalid.')
  }

  return {
    accessKeyId,
    secretKey,
    sessionToken,
    expiresAt: expiration ? expiration * 1_000 : Date.now() + 50 * 60_000,
  }
}

async function getGuestCredentials(): Promise<GuestCredentials> {
  if (cachedCredentials && cachedCredentials.expiresAt - CREDENTIALS_REFRESH_MARGIN_MS > Date.now()) {
    return cachedCredentials
  }

  credentialsRequest ??= requestGuestCredentials()
    .then((credentials) => {
      cachedCredentials = credentials
      return credentials
    })
    .finally(() => {
      credentialsRequest = null
    })

  return credentialsRequest
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac('sha256', key).update(value).digest()
}

/** Codifica RFC 3986 usata da AWS per il percorso canonico. */
function encodeCanonicalPath(path: string): string {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment).replace(/[!'()*]/g, (char) =>
      `%${char.charCodeAt(0).toString(16).toUpperCase()}`))
    .join('/')
}

/** Firma AWS Signature Version 4 per API Gateway (servizio execute-api). */
export function signPunRequest(
  {
    method,
    path,
    body,
    credentials,
    now = new Date(),
  }: {
    method: 'GET' | 'POST'
    path: string
    body: string
    credentials: Pick<GuestCredentials, 'accessKeyId' | 'secretKey' | 'sessionToken'>
    now?: Date
  },
): Record<string, string> {
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const date = amzDate.slice(0, 8)
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    host: PUN_API_HOST,
    'x-amz-date': amzDate,
    'x-amz-security-token': credentials.sessionToken,
  }
  const signedHeaderNames = Object.keys(headers).sort()
  const canonicalHeaders = signedHeaderNames.map((name) => `${name}:${headers[name]}\n`).join('')
  const signedHeaders = signedHeaderNames.join(';')
  // Il percorso arriva già codificato una volta: API Gateway lo ricodifica
  // per la stringa canonica.
  const canonicalRequest = [
    method,
    encodeCanonicalPath(path),
    '',
    canonicalHeaders,
    signedHeaders,
    sha256Hex(body),
  ].join('\n')
  const scope = `${date}/${PUN_REGION}/execute-api/aws4_request`
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n')
  const signingKey = ['execute-api', 'aws4_request'].reduce(
    (key, part) => hmac(key, part),
    hmac(hmac(`AWS4${credentials.secretKey}`, date), PUN_REGION),
  )
  const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex')

  return {
    'Content-Type': headers['content-type'],
    'X-Amz-Date': amzDate,
    'X-Amz-Security-Token': credentials.sessionToken,
    Authorization: `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  }
}

/**
 * Chiamata firmata all'API PUN. Restituisce null quando la PUN risponde 404
 * "No charging points found" (ricerca senza risultati).
 */
async function callPun(method: 'GET' | 'POST', path: string, payload?: unknown): Promise<unknown> {
  const credentials = await getGuestCredentials()
  const body = payload === undefined ? '' : JSON.stringify(payload)
  const response = await fetchWithTimeout(`https://${PUN_API_HOST}${path}`, {
    method,
    headers: signPunRequest({ method, path, body, credentials }),
    body: body === '' ? undefined : body,
  })

  if (response.status === 404) {
    return null
  }

  if (!response.ok) {
    // Credenziali rifiutate: alla prossima chiamata se ne chiedono di nuove.
    if (response.status === 403) cachedCredentials = null
    throw new Error(`PUN request failed with HTTP status ${response.status}.`)
  }

  return response.json()
}

function buildSearchBody(params: PunSearchParams, page: number): Record<string, unknown> {
  const body: Record<string, unknown> = {
    page,
    size: PUN_SEARCH_PAGE_SIZE,
    search_area: {
      range: params.rangeKm,
      latitude: params.latitude,
      longitude: params.longitude,
    },
  }

  if (params.powerRangeKw) {
    body.max_electric_power = {
      minPower: Math.round(params.powerRangeKw.min * 1_000),
      maxPower: Math.round(params.powerRangeKw.max * 1_000),
    }
  } else if (params.minPowerKw && params.minPowerKw > 0) {
    // La PUN lavora in watt; 450 kW è il massimo del filtro del portale.
    body.max_electric_power = { minPower: Math.round(params.minPowerKw * 1_000), maxPower: 450_000 }
  }

  if (params.connector) {
    body.connectors_standard = [params.connector]
  }

  if (params.tariffRange) {
    body.max_tariff_energy = { minPrice: params.tariffRange.min, maxPrice: params.tariffRange.max }
  }

  return body
}

function parseSearchEvse(value: unknown): PunSearchEvse | null {
  if (!isRecord(value) || !isRecord(value.coordinates)) return null

  const evseId = asString(value.evse_id)
  const latitude = asFiniteNumber(value.coordinates.latitude)
  const longitude = asFiniteNumber(value.coordinates.longitude)

  if (!evseId || latitude === null || longitude === null) return null
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null

  return { evseId, status: asString(value.status) ?? 'UNKNOWN', latitude, longitude }
}

/** Punti di ricarica nell'area, con stato in tempo reale. */
export async function searchPunEvses(params: PunSearchParams): Promise<PunSearchEvse[]> {
  const evses: PunSearchEvse[] = []

  // Una pagina basta quasi sempre (Milano 15 km: ~6.500 punti); il limite
  // evita cicli infiniti se la PUN cambia la paginazione.
  for (let page = 0; page < 5; page += 1) {
    const result = await callPun('POST', '/v1/chargepoints/public/map/search', buildSearchBody(params, page))

    if (result === null) break

    if (!isRecord(result) || !Array.isArray(result.content)) {
      throw new Error('PUN search returned an invalid response.')
    }

    evses.push(...result.content.flatMap((item) => parseSearchEvse(item) ?? []))

    const isLast = result.last === true || result.content.length < PUN_SEARCH_PAGE_SIZE
    if (isLast) break
  }

  return evses
}

function parseConnector(value: unknown): PunConnector | null {
  if (!isRecord(value)) return null

  const standard = asString(value.standard)
  if (!standard) return null

  const watts = asFiniteNumber(value.max_electric_power)

  return {
    standard,
    powerType: asString(value.power_type),
    maxPowerKw: watts !== null && watts > 0 ? Math.round(watts / 100) / 10 : null,
  }
}

function parseEvseDetail(value: unknown): PunEvseDetail | null {
  if (!isRecord(value)) return null

  const evseId = asString(value.evse_id)
  const location = isRecord(value.location) ? value.location : {}
  const coordinates = isRecord(value.coordinates)
    ? value.coordinates
    : isRecord(location.coordinates)
      ? location.coordinates
      : {}
  const latitude = asFiniteNumber(coordinates.latitude)
  const longitude = asFiniteNumber(coordinates.longitude)

  if (!evseId || latitude === null || longitude === null) return null

  const openingTimes = isRecord(location.opening_times) ? location.opening_times : {}

  return {
    evseId,
    status: asString(value.status) ?? 'UNKNOWN',
    operator: asString(value.businessName),
    address: asString(location.address),
    city: asString(location.city),
    province: asString(location.state),
    postalCode: asString(location.postal_code),
    latitude,
    longitude,
    locationId: asString(value.locationId),
    isOpen24h: openingTimes.twentyfourseven === true,
    connectors: Array.isArray(value.connectors)
      ? value.connectors.flatMap((connector) => parseConnector(connector) ?? [])
      : [],
  }
}

/** Dettagli (operatore, indirizzo, connettori) di al massimo 100 punti. */
export async function getPunEvseDetails(evseIds: string[]): Promise<PunEvseDetail[]> {
  if (evseIds.length === 0) return []

  if (evseIds.length > PUN_GROUP_MAX_IDS) {
    throw new Error(`PUN details support at most ${PUN_GROUP_MAX_IDS} charge points.`)
  }

  const result = await callPun('POST', '/v1/chargepoints/group', evseIds)

  if (result === null) return []

  if (!Array.isArray(result)) {
    throw new Error('PUN details returned an invalid response.')
  }

  return result.flatMap((item) => parseEvseDetail(item) ?? [])
}

/** Solo per i test: azzera le credenziali in memoria. */
export function resetPunCredentialsForTests() {
  cachedCredentials = null
  credentialsRequest = null
}
