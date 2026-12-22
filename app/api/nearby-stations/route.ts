import { selectCandidatesByNetFuel } from '../../../lib/calculation/rankNearbyStations'
import { isSupportedFuelType } from '../../../lib/fuels/supportedFuelTypes'
import { getNearbyStations } from '../../../lib/stations/getNearbyStations'
import { spreadStations } from '../../../lib/stations/spreadStations'

const DEFAULT_RADIUS_METERS = 15_000
const DEFAULT_LIMIT = 20
const DEFAULT_FUEL_TYPE = 'Benzina'
/**
 * Impianti letti per scegliere i candidati del calcolo: tutti quelli nel
 * raggio (a Roma circa 700 entro 15 km). 1.000 è anche il massimo di righe
 * che Supabase restituisce per chiamata.
 */
const CANDIDATE_POOL_LIMIT = 1_000
const MAX_LIMIT = 100
/**
 * Raggio massimo accettato: il calcolo usa 15 km e la mappa prezzi al massimo
 * 20 km (MAX_VIEW_RADIUS_METERS). 50 km lascia margine alle versioni vecchie
 * dell'app senza permettere ricerche PostGIS su tutta Italia.
 */
const MAX_RADIUS_METERS = 50_000
/** La mappa prezzi può chiedere più impianti, distribuiti sull'area (spread). */
const MAX_SPREAD_LIMIT = 300
const MAX_REFUEL_AMOUNT = 1_000
const MAX_CONSUMPTION = 50

function parseNumber(value: string | null): number | null {
  if (value === null || value.trim() === '') {
    return null
  }

  const parsedValue = Number(value)

  return Number.isFinite(parsedValue) ? parsedValue : null
}

function parseIsSelf(value: string): boolean | null {
  if (value === 'true') {
    return true
  }

  if (value === 'false') {
    return false
  }

  return null
}

export async function GET(request: Request): Promise<Response> {
  const searchParams = new URL(request.url).searchParams
  const latitude = parseNumber(searchParams.get('lat'))
  const longitude = parseNumber(searchParams.get('lng'))
  const radiusParam = searchParams.get('radius')
  const limitParam = searchParams.get('limit')
  const isSelfParam = searchParams.get('isSelf')
  const fuelType = searchParams.get('fuelType') ?? DEFAULT_FUEL_TYPE
  const radiusMeters =
    radiusParam === null ? DEFAULT_RADIUS_METERS : parseNumber(radiusParam)
  const limit = limitParam === null ? DEFAULT_LIMIT : parseNumber(limitParam)
  const isSelf = isSelfParam === null ? true : parseIsSelf(isSelfParam)
  // Con importo e consumo i risultati sono i candidati per il calcolo, scelti
  // per litri netti massimi invece che per vicinanza (selectCandidatesByNetFuel).
  // Senza, l'ordine resta per distanza (mappa prezzi, versioni vecchie dell'app).
  const refuelAmountParam = searchParams.get('refuelAmount')
  const consumptionParam = searchParams.get('consumption')
  const wantsCandidates = refuelAmountParam !== null || consumptionParam !== null
  const refuelAmount = parseNumber(refuelAmountParam)
  const consumption = parseNumber(consumptionParam)
  // spread=true (mappa prezzi): impianti distribuiti su tutta l'area invece
  // dei più vicini al centro, con l'indicazione se sono tutti.
  const spreadParam = searchParams.get('spread')
  const spread = spreadParam === 'true'

  const hasInvalidInput =
    latitude === null ||
    latitude < -90 ||
    latitude > 90 ||
    longitude === null ||
    longitude < -180 ||
    longitude > 180 ||
    radiusMeters === null ||
    radiusMeters <= 0 ||
    radiusMeters > MAX_RADIUS_METERS ||
    limit === null ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > (spread ? MAX_SPREAD_LIMIT : MAX_LIMIT) ||
    (spreadParam !== null && spreadParam !== 'true' && spreadParam !== 'false') ||
    (spread && wantsCandidates) ||
    !isSupportedFuelType(fuelType) ||
    isSelf === null ||
    (wantsCandidates &&
      (refuelAmount === null ||
        refuelAmount <= 0 ||
        refuelAmount > MAX_REFUEL_AMOUNT ||
        consumption === null ||
        consumption <= 0 ||
        consumption > MAX_CONSUMPTION))

  if (hasInvalidInput) {
    return Response.json(
      {
        error:
          'Invalid query parameters. lat must be between -90 and 90, lng between -180 and 180, radius greater than 0 and at most 50000, limit an integer between 1 and 100 (300 with spread=true), fuelType one of Benzina, Gasolio, or GPL, isSelf must be true or false, and refuelAmount (0-1000) and consumption (0-50) must be given together.',
      },
      { status: 400 },
    )
  }

  try {
    const stations = await getNearbyStations(
      latitude,
      longitude,
      radiusMeters,
      wantsCandidates || spread ? CANDIDATE_POOL_LIMIT : limit,
      fuelType,
      isSelf,
    )

    if (wantsCandidates && refuelAmount !== null && consumption !== null) {
      return Response.json({
        stations: selectCandidatesByNetFuel(stations, {
          refuelAmount,
          consumptionLitersPer100Km: consumption,
          limit,
        }),
      })
    }

    if (spread) {
      // Con 1.000 impianti la lettura è troncata: l'area è completa solo
      // fino al più lontano ricevuto.
      const truncated = stations.length >= CANDIDATE_POOL_LIMIT
      const coveredRadiusMeters = truncated
        ? Math.max(0, ...stations.map((station) => station.distanceMeters))
        : radiusMeters

      return Response.json({
        stations: spreadStations(stations, { latitude, longitude }, coveredRadiusMeters, limit),
        complete: stations.length <= limit,
        coveredRadiusMeters,
      })
    }

    return Response.json({ stations })
  } catch {
    return Response.json(
      { error: 'Unable to retrieve nearby stations.' },
      { status: 500 },
    )
  }
}
