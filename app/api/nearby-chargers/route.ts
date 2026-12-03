import {
  placeUnpricedChargers,
  rankNearbyChargers,
  selectChargerCandidates,
  selectUnpricedChargers,
} from '../../../lib/calculation/rankNearbyChargers'
import {
  groupEvsesIntoLocations,
  summarizeLocationDetails,
  type ChargingLocation,
  type ChargingLocationDetails,
  type ChargingPriceList,
  type NearbyChargersResponse,
} from '../../../lib/ev/chargingLocations'
import { getListPrices, getOperatorTariffById } from '../../../lib/ev/operatorTariffs'
import {
  getPunEvseDetails,
  PUN_GROUP_MAX_IDS,
  searchPunEvses,
  type PunConnectorCategory,
  type PunEvseDetail,
} from '../../../lib/ev/punClient'
import { getPunPowerBandsForArea } from '../../../lib/ev/punPowerBands'
import { getPunTariffsForArea } from '../../../lib/ev/punTariffs'
import { getMapboxRouteMatrix } from '../../../lib/maps/getMapboxRouteMatrix'

const DEFAULT_RADIUS_KM = 10
const MAX_RADIUS_KM = 25
const MAX_CHARGE_AMOUNT = 500
const MIN_CONSUMPTION = 5
const MAX_CONSUMPTION = 50
const MIN_USER_PRICE = 0.05
const MAX_USER_PRICE = 2
const ALLOWED_MIN_POWER_KW = new Set([0, 22, 50, 150])
const CONNECTORS = new Set<PunConnectorCategory>(['CCS2', 'Type2', 'CHAdeMO'])
const RESULTS_LIMIT = 10
/** Mapbox Matrix accetta al massimo 20 destinazioni. */
const MATRIX_DESTINATIONS = 20
/** Stazioni senza prezzo da mostrare: poche accanto alla classifica, di più se non c'è. */
const UNPRICED_WITH_RANKING = 3
const UNPRICED_WITHOUT_RANKING = 5
/**
 * Prezzi PUN e fasce di potenza della zona costano qualche secondo alla
 * prima ricerca (poi restano in memoria). Se l'utente ha indicato il suo
 * prezzo non lo facciamo aspettare oltre: si procede senza, e intanto
 * continuano a caricarsi per le ricerche successive.
 */
const AREA_DATA_WAIT_WITH_USER_PRICE_MS = 3_000

function parseNumber(value: string | null): number | null {
  if (value === null || value.trim() === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function invalidInput(): Response {
  return Response.json(
    {
      error:
        'Invalid query parameters. lat/lng must be valid coordinates, amount between 0 and 500, consumption between 5 and 50 kWh/100 km, price (optional) between 0.05 and 2 €/kWh, minPower one of 0, 22, 50, 150, connector one of CCS2, Type2, CHAdeMO, radius between 1 and 25 km, onlyAvailable true or false.',
    },
    { status: 400 },
  )
}

async function waitAreaData<V>(
  data: Promise<ReadonlyMap<string, V>>,
  hasUserPrice: boolean,
): Promise<ReadonlyMap<string, V>> {
  if (!hasUserPrice) return data

  const timeout = new Promise<ReadonlyMap<string, V>>((resolve) => {
    setTimeout(() => resolve(new Map<string, V>()), AREA_DATA_WAIT_WITH_USER_PRICE_MS)
  })
  return Promise.race([data, timeout])
}

async function loadDetails(locations: ChargingLocation[]): Promise<Map<string, ChargingLocationDetails>> {
  const evseIds = locations.flatMap((location) => location.evseIds).slice(0, PUN_GROUP_MAX_IDS)
  let evseDetails: PunEvseDetail[] = []

  try {
    evseDetails = await getPunEvseDetails(evseIds)
  } catch (error) {
    // Senza dettagli la classifica resta valida: mostriamo posizione e prezzo.
    console.error('PUN charge point details unavailable', error)
  }

  const byEvse = new Map(evseDetails.map((detail) => [detail.evseId, detail]))
  const detailsByLocation = new Map<string, ChargingLocationDetails>()

  for (const location of locations) {
    const summary = summarizeLocationDetails(
      location.evseIds.flatMap((evseId) => byEvse.get(evseId) ?? []),
    )
    if (summary) detailsByLocation.set(location.id, summary)
  }

  return detailsByLocation
}

function getPriceList(tariffId: string | null): ChargingPriceList | null {
  const tariff = tariffId ? getOperatorTariffById(tariffId) : null
  if (!tariff) return null

  return {
    name: tariff.name,
    productName: tariff.productName,
    sourceUrl: tariff.sourceUrl,
    checkedOn: tariff.checkedOn,
    note: tariff.note ?? null,
  }
}

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams
  const latitude = parseNumber(params.get('lat'))
  const longitude = parseNumber(params.get('lng'))
  const chargeAmount = parseNumber(params.get('amount'))
  const consumption = parseNumber(params.get('consumption'))
  const priceParam = params.get('price')
  const userPrice = priceParam === null || priceParam === '' ? null : parseNumber(priceParam)
  const minPowerKw = parseNumber(params.get('minPower') ?? '0')
  const connectorParam = params.get('connector')
  const connector = connectorParam === null || connectorParam === '' ? null : connectorParam
  const radiusKm = parseNumber(params.get('radius') ?? String(DEFAULT_RADIUS_KM))
  const onlyAvailableParam = params.get('onlyAvailable') ?? 'true'

  if (
    latitude === null || latitude < -90 || latitude > 90 ||
    longitude === null || longitude < -180 || longitude > 180 ||
    chargeAmount === null || chargeAmount <= 0 || chargeAmount > MAX_CHARGE_AMOUNT ||
    consumption === null || consumption < MIN_CONSUMPTION || consumption > MAX_CONSUMPTION ||
    (priceParam !== null && priceParam !== '' &&
      (userPrice === null || userPrice < MIN_USER_PRICE || userPrice > MAX_USER_PRICE)) ||
    minPowerKw === null || !ALLOWED_MIN_POWER_KW.has(minPowerKw) ||
    (connector !== null && !CONNECTORS.has(connector as PunConnectorCategory)) ||
    radiusKm === null || radiusKm < 1 || radiusKm > MAX_RADIUS_KM ||
    (onlyAvailableParam !== 'true' && onlyAvailableParam !== 'false')
  ) {
    return invalidInput()
  }

  const origin = { latitude, longitude }
  const onlyAvailable = onlyAvailableParam === 'true'

  try {
    const area = { latitude, longitude, rangeKm: radiusKm }
    const hasUserPrice = userPrice !== null
    const [evses, tariffs, powerBands] = await Promise.all([
      // Alla PUN va solo la zona, arrotondata a circa 1 km, con il raggio
      // allargato di conseguenza: la posizione esatta resta sul nostro server.
      searchPunEvses({
        latitude: Number(latitude.toFixed(2)),
        longitude: Number(longitude.toFixed(2)),
        rangeKm: radiusKm + 1,
        minPowerKw,
        connector: (connector as PunConnectorCategory | null) ?? undefined,
      }),
      waitAreaData(getPunTariffsForArea(area), hasUserPrice),
      waitAreaData(getPunPowerBandsForArea(area), hasUserPrice),
    ])

    // Il listino dipende dall'ora (alcuni operatori hanno la tariffa notturna).
    const listPrices = getListPrices(
      evses.map((evse) => evse.evseId),
      powerBands,
      new Date(),
    )
    const locations = groupEvsesIntoLocations(evses, origin, tariffs, listPrices)
    const summary = {
      locationsFound: locations.length,
      locationsAvailable: locations.filter((location) => location.availablePoints > 0).length,
      locationsWithPunPrice: locations.filter((location) => location.punPrice !== null).length,
      locationsWithListPrice: locations.filter((location) =>
        location.punPrice === null && location.listPrice !== null).length,
    }
    const options = { chargeAmount, consumptionKWhPer100Km: consumption, userPricePerKWh: userPrice, onlyAvailable }
    const nearestUnpriced = selectUnpricedChargers(locations, options, UNPRICED_WITH_RANKING)
    const candidates = selectChargerCandidates(locations, options, MATRIX_DESTINATIONS - nearestUnpriced.length)
    const unpricedPool = candidates.length > 0
      ? nearestUnpriced
      : selectUnpricedChargers(locations, options, UNPRICED_WITHOUT_RANKING)

    if (candidates.length === 0 && unpricedPool.length === 0) {
      return Response.json({ results: [], unpriced: [], summary } satisfies NearbyChargersResponse)
    }

    // Una sola Matrix: prima i candidati, poi le stazioni senza prezzo.
    const routes = await getMapboxRouteMatrix(origin, [...candidates, ...unpricedPool])
    const ranked = rankNearbyChargers({
      candidates,
      routes,
      chargeAmount,
      consumptionKWhPer100Km: consumption,
      limit: RESULTS_LIMIT,
    })
    const unpriced = placeUnpricedChargers({
      locations: unpricedPool,
      routes,
      indexOffset: candidates.length,
      maxDistanceMeters: ranked[0]?.routeDistanceMeters ?? null,
    })
    const details = await loadDetails([
      ...ranked.map(({ location }) => location),
      ...unpriced.map(({ location }) => location),
    ])

    const response: NearbyChargersResponse = {
      summary,
      unpriced: unpriced.map(({ location, routeDistanceMeters }) => ({
        id: location.id,
        latitude: location.latitude,
        longitude: location.longitude,
        totalPoints: location.totalPoints,
        availablePoints: location.availablePoints,
        routeDistanceMeters,
        details: details.get(location.id) ?? null,
      })),
      results: ranked.map(({ location, ...result }) => ({
        id: location.id,
        latitude: location.latitude,
        longitude: location.longitude,
        totalPoints: location.totalPoints,
        availablePoints: location.availablePoints,
        pricePerKWh: location.pricePerKWh,
        priceSource: location.priceSource,
        punPrice: location.punPrice,
        listPrice: location.listPrice,
        priceList: getPriceList(location.listTariffId),
        ...result,
        details: details.get(location.id) ?? null,
      })),
    }

    return Response.json(response)
  } catch (error) {
    console.error('Nearby chargers lookup failed', error)
    return Response.json({ error: 'Unable to retrieve nearby charging stations.' }, { status: 502 })
  }
}
