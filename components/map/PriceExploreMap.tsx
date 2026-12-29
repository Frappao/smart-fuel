'use client'

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'

import {
  fetchNearbyStations,
  type NearbyStation,
  type NearbyStationsResponse,
} from '../../lib/api/rifornioApiClient'
import { getStationDisplayName } from '../../lib/calculation/rankNearbyStations'
import { SUPPORTED_FUEL_TYPE_LABELS } from '../../lib/fuels/supportedFuelTypes'
import {
  formatStationLocation,
  toDisplayCase,
} from '../../lib/stations/formatStationText'
import { RoadSignPrice, splitRoadSignPrice } from '../calculation/RoadSignPrice'
import {
  MAPLIBRE_LOCALE_IT,
  OPENFREEMAP_STYLE_URL,
  applyItalianLabels,
  applyMarkerCollisions,
  createMarkerHost,
  loadMapLibre,
  type MapLibreGlobal,
  type MapLibreMapLike,
  type MapLibreMarkerLike,
} from './maplibre'
import type { FuelSelection, MapCoordinates } from './ResultsMapContext'

const ITALY_CENTER: [number, number] = [12.5, 42.2]
const ITALY_ZOOM = 4.6
const LOCATED_ZOOM = 13

// Oltre questo raggio (metà diagonale della mappa) i cartelli sarebbero
// illeggibili e la richiesta troppo ampia: chiediamo di avvicinare la mappa.
const MAX_VIEW_RADIUS_METERS = 20_000
const MIN_QUERY_RADIUS_METERS = 1_500
const STATIONS_PER_REQUEST = 200
const MAX_CACHED_STATIONS = 800
const REFRESH_DEBOUNCE_MS = 300
// Vista senza distributori: quanti cercarne attorno e quanti farne entrare
// nella mappa allargandola.
const NEARBY_LOOKUP_LIMIT = 20
const NEARBY_STATIONS_TO_SHOW = 6
// Entro questa distanza dalla posizione la vista è ancora quella del
// centraggio, non una scelta di chi sposta la mappa.
const LOCATED_TOLERANCE_METERS = 200

// communicated_at contiene l'orario MIMIT (ora italiana) salvato senza fuso:
// lo formattiamo in UTC per mostrare esattamente l'orario comunicato.
const priceDateFormatter = new Intl.DateTimeFormat('it-IT', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'UTC',
})

export interface PricedStation extends NearbyStation {
  fuelPrice: number
}

interface FetchedArea {
  latitude: number
  longitude: number
  /** Raggio entro cui l'area è rappresentata dai distributori caricati. */
  coveredRadiusMeters: number
  /**
   * Presente se la risposta era un campione distribuito sull'area (non tutti
   * i distributori): raggio della richiesta. Avvicinando la mappa sotto i
   * tre quarti di questo raggio si chiede un campione più fitto.
   */
  sampledRadiusMeters?: number
}

type MapStatus = 'starting' | 'zoomed-out' | 'loading' | 'ready' | 'empty' | 'error'

export function distanceMeters(first: MapCoordinates, second: MapCoordinates): number {
  const toRadians = (value: number) => (value * Math.PI) / 180
  const earthRadius = 6_371_000
  const deltaLat = toRadians(second.latitude - first.latitude)
  const deltaLng = toRadians(second.longitude - first.longitude)
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(toRadians(first.latitude)) *
      Math.cos(toRadians(second.latitude)) *
      Math.sin(deltaLng / 2) ** 2
  return 2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(a)))
}

/**
 * L'area visibile è già coperta da una richiesta precedente? Deve stare nel
 * raggio coperto e, se la risposta era un campione, la vista non deve essere
 * molto più stretta della richiesta: lì servono più distributori.
 */
export function isAreaCovered(
  center: MapCoordinates,
  radiusMeters: number,
  areas: FetchedArea[],
): boolean {
  return areas.some(
    (area) =>
      distanceMeters(center, area) + radiusMeters <= area.coveredRadiusMeters &&
      // Già avvicinando di un livello (raggio dimezzato) si chiede un campione nuovo.
      (area.sampledRadiusMeters === undefined || radiusMeters > area.sampledRadiusMeters * 0.75),
  )
}

/** Area coperta da una risposta: campione distribuito (spread) o i più vicini. */
export function getFetchedArea(
  center: MapCoordinates,
  requestedRadiusMeters: number,
  response: Pick<NearbyStationsResponse, 'stations' | 'complete' | 'coveredRadiusMeters'>,
  limit: number,
): FetchedArea {
  // Server senza spread (versioni vecchie): i più vicini fino al limite.
  if (response.complete === undefined || response.coveredRadiusMeters === undefined) {
    return { ...center, coveredRadiusMeters: getCoveredRadius(requestedRadiusMeters, response.stations, limit) }
  }

  return {
    ...center,
    coveredRadiusMeters: response.coveredRadiusMeters,
    ...(response.complete ? {} : { sampledRadiusMeters: requestedRadiusMeters }),
  }
}

export function getCoveredRadius(
  requestedRadiusMeters: number,
  stations: Pick<NearbyStation, 'distanceMeters'>[],
  limit: number,
): number {
  if (stations.length < limit) return requestedRadiusMeters
  return Math.max(0, ...stations.map((station) => station.distanceMeters))
}

export function hasValidPrice(station: NearbyStation): station is PricedStation {
  return (
    typeof station.fuelPrice === 'number' &&
    Number.isFinite(station.fuelPrice) &&
    station.fuelPrice > 0
  )
}

interface MapView {
  center: MapCoordinates
  northEast: MapCoordinates
  width: number
  height: number
  zoom: number
  /** Pixel coperti in basso da un pannello sovrapposto. */
  bottomInset: number
}

interface NearbyView {
  center: MapCoordinates
  zoom: number
}

/**
 * Vista in cui entrano i distributori più vicini (fino a
 * NEARBY_STATIONS_TO_SHOW), di norma allargando senza spostare il centro. Non
 * supera mai MAX_VIEW_RADIUS_METERS, dove i prezzi non si caricano più: se lì
 * non se ne vede ancora nessuno (schermi stretti) il centro va a metà strada
 * verso il più vicino, così restano visibili entrambi. null se non basta.
 */
export function getViewToShowNearby(view: MapView, stations: MapCoordinates[]): NearbyView | null {
  const { center, northEast, width, height, zoom, bottomInset } = view
  const viewRadius = distanceMeters(center, northEast)
  if (width <= 0 || height <= 0 || viewRadius <= 0) return null

  const pixelsPerLongitude = width / 2 / (northEast.longitude - center.longitude)
  const pixelsPerLatitude = height / 2 / (northEast.latitude - center.latitude)
  // Margini per il cartellino, l'avviso in alto e i controlli.
  const usableSide = Math.max(1, width / 2 - 40)
  const usableTop = Math.max(1, height / 2 - 70)
  const usableBottom = Math.max(1, height / 2 - bottomInset - 20)

  const factors = stations
    .map((station) => {
      const x = Math.abs(station.longitude - center.longitude) * pixelsPerLongitude
      const y = (station.latitude - center.latitude) * pixelsPerLatitude
      return Math.max(x / usableSide, y > 0 ? y / usableTop : -y / usableBottom)
    })
    .sort((first, second) => first - second)

  const maxFactor = (MAX_VIEW_RADIUS_METERS * 0.98) / viewRadius
  if (factors.length === 0) return null

  if (factors[0] <= maxFactor) {
    const wanted = factors[Math.min(NEARBY_STATIONS_TO_SHOW, factors.length) - 1]
    return { center, zoom: zoom - Math.log2(Math.max(1, Math.min(wanted, maxFactor))) }
  }

  const nearest = stations.reduce((first, second) =>
    distanceMeters(center, second) < distanceMeters(center, first) ? second : first,
  )
  const halfLongitude = (nearest.longitude - center.longitude) / 2
  const halfLatitude = (nearest.latitude - center.latitude) / 2
  const factorFromMidpoint = Math.max(
    (Math.abs(halfLongitude) * pixelsPerLongitude) / usableSide,
    (Math.abs(halfLatitude) * pixelsPerLatitude) / Math.min(usableTop, usableBottom),
  )
  if (factorFromMidpoint > maxFactor) return null

  return {
    center: {
      latitude: center.latitude + halfLatitude,
      longitude: center.longitude + halfLongitude,
    },
    zoom: zoom - Math.log2(Math.max(1, maxFactor)),
  }
}

function showNearbyView(map: MapLibreMapLike, view: NearbyView) {
  map.easeTo({
    center: [view.center.longitude, view.center.latitude],
    zoom: view.zoom,
    duration: 600,
  })
}

function shortBrand(station: NearbyStation): string {
  const raw =
    toDisplayCase(station.brand?.trim() || null) ?? getStationDisplayName(station)
  return raw.length <= 11 ? raw : `${raw.slice(0, 10)}…`
}

function formatPriceDate(value: string | null): string | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : priceDateFormatter.format(date)
}

function createPriceTag(station: PricedStation): HTMLButtonElement {
  const { main, millesimi, fullText } = splitRoadSignPrice(station.fuelPrice)
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'rifornio-price-tag'
  button.setAttribute(
    'aria-label',
    `${getStationDisplayName(station)}: ${fullText} euro al litro`,
  )

  const brand = document.createElement('span')
  brand.className = 'rifornio-price-tag-brand'
  brand.textContent = shortBrand(station)

  const price = document.createElement('span')
  price.className = 'rifornio-price-tag-price'
  price.textContent = main
  if (millesimi) {
    const sup = document.createElement('sup')
    sup.textContent = millesimi
    price.appendChild(sup)
  }

  button.append(brand, price)
  return button
}

function createOriginDot(): HTMLDivElement {
  const dot = document.createElement('div')
  dot.className = 'rifornio-origin-dot'
  dot.title = 'La tua posizione'
  return dot
}

function StatusPill({ children, tone = 'neutral' }: { children: string; tone?: 'neutral' | 'error' }) {
  return (
    <p
      aria-live="polite"
      className={tone === 'error' ? 'price-map__status price-map__status--error' : 'price-map__status'}
    >
      {children}
    </p>
  )
}

function SelectedStationCard({
  station,
  actions,
  onClose,
}: {
  station: PricedStation
  actions: ReactNode
  onClose: () => void
}) {
  const name = getStationDisplayName(station)
  const brand = toDisplayCase(station.brand?.trim() || null)
  const showBrand =
    brand !== null &&
    !name.toLocaleLowerCase('it-IT').includes(brand.toLocaleLowerCase('it-IT'))
  const location = formatStationLocation(station.address, station.city)
  const priceDate = formatPriceDate(station.communicatedAt)

  return (
    <section aria-label={`Distributore ${name}`} className="price-map__card">
      <div className="price-map__card-head">
        <div className="price-map__card-title">
          <p className="price-map__card-name">
            {showBrand ? <span className="price-map__card-brand">{brand}</span> : null}
            <strong>{name}</strong>
          </p>
          {location ? <p className="price-map__card-location">{location}</p> : null}
        </div>
        <p className="price-map__card-price">
          <RoadSignPrice price={station.fuelPrice} />
          <small>€/L</small>
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Chiudi"
          className="price-map__card-close"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor">
            <path d="M5.3 4 4 5.3 8.7 10 4 14.7 5.3 16 10 11.3l4.7 4.7 1.3-1.3L11.3 10 16 5.3 14.7 4 10 8.7z" />
          </svg>
        </button>
      </div>
      <p className="price-map__card-date">
        {priceDate ? `Prezzo comunicato il ${priceDate}` : 'Data del prezzo non disponibile'}
      </p>
      <div className="price-map__card-actions">{actions}</div>
    </section>
  )
}

/**
 * Mappa dei prezzi prima del calcolo: mostra i prezzi di tutti i distributori
 * nell'area visibile, tutti con lo stesso cartello neutro. Nessuno viene
 * indicato come "migliore": la convenienza la decide il calcolo (prezzo,
 * strada e consumo), che poi mostra il vincente con il suo percorso.
 */
export interface PriceExploreMapProps {
  fuelSelection: FuelSelection
  /** Base URL dell'API (l'app chiama https://rifornio.it, il sito sé stesso). */
  apiBaseUrl?: string
  /** Posizione attuale, chiedendo il permesso se serve (tocco su "La mia posizione"). */
  locate: () => Promise<MapCoordinates>
  /**
   * Centrare sulla posizione all'apertura? true → la mappa chiama `locate`
   * appena pronta. Il sito risponde true se il permesso non è negato (il
   * browser chiede subito); l'app solo se è già concesso (nessuna richiesta).
   */
  shouldLocateOnOpen?: () => Promise<boolean>
  /** Pulsanti della scheda del distributore scelto (navigatore, calcolo). */
  renderStationActions: (station: PricedStation) => ReactNode
  /** Pixel coperti in basso da un pannello sovrapposto: i controlli salgono. */
  bottomInset?: number
}

export function PriceExploreMap({
  fuelSelection,
  apiBaseUrl,
  locate: getPosition,
  shouldLocateOnOpen,
  renderStationActions,
  bottomInset = 0,
}: PriceExploreMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<MapLibreMapLike | null>(null)
  const maplibreRef = useRef<MapLibreGlobal | null>(null)
  const markersRef = useRef<
    Map<number, { marker: MapLibreMarkerLike; host: HTMLElement; button: HTMLButtonElement }>
  >(new Map())
  const originMarkerRef = useRef<MapLibreMarkerLike | null>(null)
  const stationsRef = useRef<Map<number, PricedStation>>(new Map())
  const fetchedAreasRef = useRef<FetchedArea[]>([])
  const collisionOrderRef = useRef<number[]>([])
  const requestIdRef = useRef(0)
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fuelSelectionRef = useRef(fuelSelection)
  const selectedIdRef = useRef<number | null>(null)
  const refreshRef = useRef<() => void>(() => {})
  const bottomInsetRef = useRef(bottomInset)
  /** Posizione appena centrata: se lì non c'è niente la mappa si allarga da sola. */
  const locatedRef = useRef<MapCoordinates | null>(null)

  const [mapReady, setMapReady] = useState(false)
  const [mapFailed, setMapFailed] = useState(false)
  const [status, setStatus] = useState<MapStatus>('starting')
  const [selectedStation, setSelectedStation] = useState<PricedStation | null>(null)
  const [isLocating, setIsLocating] = useState(false)
  const [locateError, setLocateError] = useState<string | null>(null)
  const [nearbyView, setNearbyView] = useState<NearbyView | null>(null)

  useEffect(() => {
    bottomInsetRef.current = bottomInset
  }, [bottomInset])

  const runCollisions = useCallback(() => {
    const selectedId = selectedIdRef.current
    const ids = collisionOrderRef.current
    const ordered = selectedId === null ? ids : [selectedId, ...ids.filter((id) => id !== selectedId)]
    applyMarkerCollisions(
      ordered
        .map((id) => markersRef.current.get(id)?.button)
        .filter((button): button is HTMLButtonElement => Boolean(button)),
    )
  }, [])

  const selectStation = useCallback(
    (station: PricedStation | null) => {
      const previousId = selectedIdRef.current
      if (previousId !== null) {
        const previous = markersRef.current.get(previousId)
        previous?.button.removeAttribute('data-selected')
        if (previous) previous.host.style.zIndex = ''
      }
      selectedIdRef.current = station?.id ?? null
      if (station) {
        const current = markersRef.current.get(station.id)
        current?.button.setAttribute('data-selected', 'true')
        if (current) current.host.style.zIndex = '20'

        // La scheda copre la metà bassa della mappa: se il cartellino ci
        // finisce sotto, la mappa scorre quel tanto che basta per mostrarlo.
        const container = containerRef.current
        if (current && container && mapRef.current) {
          const mapRect = container.getBoundingClientRect()
          const tagRect = current.host.getBoundingClientRect()
          if (tagRect.bottom > mapRect.top + mapRect.height * 0.5) {
            mapRef.current.easeTo({
              center: [station.longitude, station.latitude],
              offset: [0, -mapRect.height * 0.18],
              duration: 350,
            })
          }
        }
      }
      setSelectedStation(station)
      runCollisions()
    },
    [runCollisions],
  )

  const syncMarkers = useCallback(
    (center: MapCoordinates) => {
      const map = mapRef.current
      const maplibregl = maplibreRef.current
      if (!map || !maplibregl) return

      const stations = stationsRef.current
      const markers = markersRef.current

      for (const [id, entry] of markers) {
        if (!stations.has(id)) {
          entry.marker.remove()
          markers.delete(id)
        }
      }

      for (const station of stations.values()) {
        if (markers.has(station.id)) continue
        const button = createPriceTag(station)
        button.addEventListener('click', (event) => {
          event.stopPropagation()
          selectStation(station)
        })
        const host = createMarkerHost(button)
        const marker = new maplibregl.Marker({ element: host, anchor: 'bottom' })
          .setLngLat([station.longitude, station.latitude])
          .addTo(map)
        markers.set(station.id, { marker, host, button })
      }

      // Restano leggibili per primi i distributori più vicini al centro di
      // quello che stai guardando; gli altri, se si sovrappongono, diventano
      // un pallino finché non ingrandisci.
      collisionOrderRef.current = [...stations.values()]
        .map((station) => ({ id: station.id, distance: distanceMeters(center, station) }))
        .sort((first, second) => first.distance - second.distance)
        .map((entry) => entry.id)

      runCollisions()
    },
    [runCollisions, selectStation],
  )

  const refresh = useCallback(async () => {
    const map = mapRef.current
    const container = containerRef.current
    // A metà di un'animazione l'area è provvisoria: ci pensa il moveend finale.
    if (!map || !container || map.isMoving()) return

    const centerLngLat = map.getCenter()
    const center = { latitude: centerLngLat.lat, longitude: centerLngLat.lng }
    const northEast = map.getBounds().getNorthEast()
    const viewRadius = distanceMeters(center, {
      latitude: northEast.lat,
      longitude: northEast.lng,
    })

    if (viewRadius > MAX_VIEW_RADIUS_METERS) {
      container.dataset.zoomedOut = 'true'
      requestIdRef.current += 1
      setStatus('zoomed-out')
      return
    }

    delete container.dataset.zoomedOut
    const radius = Math.max(MIN_QUERY_RADIUS_METERS, Math.ceil(viewRadius))

    const requestId = ++requestIdRef.current
    const selection = fuelSelectionRef.current
    const stations = stationsRef.current

    /** Carica un'area in memoria; false se nel frattempo la vista è cambiata. */
    const loadArea = async (areaRadius: number, limit: number, spread: boolean) => {
      const response = await fetchNearbyStations(
        {
          latitude: center.latitude,
          longitude: center.longitude,
          radius: areaRadius,
          limit,
          fuelType: selection.fuelType,
          isSelf: selection.isSelf,
          ...(spread ? { spread } : {}),
        },
        apiBaseUrl,
      )
      if (requestId !== requestIdRef.current) return false

      fetchedAreasRef.current.push(getFetchedArea(center, areaRadius, response, limit))
      for (const station of response.stations) {
        if (hasValidPrice(station)) stations.set(station.id, station)
      }

      // Teniamo in memoria al massimo qualche centinaio di distributori:
      // si scartano i più lontani da dove stai guardando.
      if (stations.size > MAX_CACHED_STATIONS) {
        const keep = [...stations.values()]
          .sort((first, second) => distanceMeters(center, first) - distanceMeters(center, second))
          .slice(0, MAX_CACHED_STATIONS)
        stations.clear()
        for (const station of keep) stations.set(station.id, station)
        fetchedAreasRef.current = fetchedAreasRef.current.slice(-1)
        if (selectedIdRef.current !== null && !stations.has(selectedIdRef.current)) {
          selectStation(null)
        }
      }
      return true
    }

    try {
      if (!isAreaCovered(center, radius, fetchedAreasRef.current)) {
        setStatus('loading')
        if (!(await loadArea(radius, STATIONS_PER_REQUEST, true))) return
      }
      syncMarkers(center)

      const bounds = map.getBounds()
      const hasVisibleStation = [...stations.values()].some((station) =>
        bounds.contains([station.longitude, station.latitude]),
      )
      if (hasVisibleStation) {
        locatedRef.current = null
        setNearbyView(null)
        setStatus('ready')
        return
      }
    } catch {
      if (requestId === requestIdRef.current) setStatus('error')
      return
    }

    // Vista vuota: il calcolo cerca in un raggio più ampio, quindi un
    // distributore può essere appena fuori dal bordo. Lo cerchiamo per non far
    // credere che in zona non ce ne siano.
    let nextNearbyView: NearbyView | null = null
    try {
      if (!isAreaCovered(center, MAX_VIEW_RADIUS_METERS, fetchedAreasRef.current)) {
        if (!(await loadArea(MAX_VIEW_RADIUS_METERS, NEARBY_LOOKUP_LIMIT, false))) return
        syncMarkers(center)
      }
      nextNearbyView = getViewToShowNearby(
        {
          center,
          northEast: { latitude: northEast.lat, longitude: northEast.lng },
          width: container.clientWidth,
          height: container.clientHeight,
          zoom: map.getZoom(),
          bottomInset: bottomInsetRef.current,
        },
        [...stations.values()],
      )
    } catch {
      // Resta l'avviso che qui non ce ne sono.
      if (requestId !== requestIdRef.current) return
    }

    const located = locatedRef.current
    locatedRef.current = null
    if (
      nextNearbyView !== null &&
      located &&
      !map.isMoving() &&
      distanceMeters(center, located) < LOCATED_TOLERANCE_METERS
    ) {
      showNearbyView(map, nextNearbyView)
      return
    }
    setNearbyView(nextNearbyView)
    setStatus('empty')
  }, [apiBaseUrl, selectStation, syncMarkers])

  useEffect(() => {
    refreshRef.current = () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
      refreshTimerRef.current = setTimeout(() => void refresh(), REFRESH_DEBOUNCE_MS)
    }
  }, [refresh])

  const showPosition = useCallback((position: MapCoordinates) => {
    const map = mapRef.current
    const maplibregl = maplibreRef.current
    if (!map || !maplibregl) return

    locatedRef.current = position
    const lngLat: [number, number] = [position.longitude, position.latitude]
    if (originMarkerRef.current) {
      originMarkerRef.current.setLngLat(lngLat)
    } else {
      originMarkerRef.current = new maplibregl.Marker({
        element: createOriginDot(),
        anchor: 'center',
      })
        .setLngLat(lngLat)
        .addTo(map)
    }
    map.flyTo({ center: lngLat, zoom: Math.max(map.getZoom(), LOCATED_ZOOM), duration: 900 })
  }, [])

  const locate = useCallback(async () => {
    setIsLocating(true)
    setLocateError(null)
    try {
      const position = await getPosition()
      showPosition(position)
    } catch {
      setLocateError('Posizione non disponibile: sposta la mappa sulla tua zona.')
    } finally {
      setIsLocating(false)
    }
  }, [getPosition, showPosition])

  // Creazione della mappa, una volta sola.
  useEffect(() => {
    let cancelled = false
    const markers = markersRef.current

    async function init() {
      const maplibregl = await loadMapLibre()
      const container = containerRef.current
      if (cancelled || !container) return
      if (!maplibregl) {
        setMapFailed(true)
        return
      }

      try {
        const map = new maplibregl.Map({
          container,
          style: OPENFREEMAP_STYLE_URL,
          center: ITALY_CENTER,
          zoom: ITALY_ZOOM,
          attributionControl: { compact: true },
          cooperativeGestures: true,
          locale: MAPLIBRE_LOCALE_IT,
        })
        map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
        mapRef.current = map
        maplibreRef.current = maplibregl

        map.on('load', () => {
          if (cancelled) return
          // Attribuzione OSM sempre presente ma chiusa nel pulsante "i":
          // aperta coprirebbe il pulsante "La mia posizione".
          container
            .querySelector('.maplibregl-ctrl-attrib')
            ?.classList.remove('maplibregl-compact-show')
          applyItalianLabels(map)
          setMapReady(true)
          refreshRef.current()
        })
        map.on('moveend', () => {
          runCollisions()
          refreshRef.current()
        })
        map.on('click', () => {
          if (selectedIdRef.current !== null) selectStation(null)
        })
      } catch {
        setMapFailed(true)
      }
    }

    void init()

    return () => {
      cancelled = true
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
      for (const entry of markers.values()) entry.marker.remove()
      markers.clear()
      originMarkerRef.current?.remove()
      originMarkerRef.current = null
      mapRef.current?.remove()
      mapRef.current = null
    }
  }, [runCollisions, selectStation])

  // All'apertura la mappa va sulla tua zona se chi la usa lo consente
  // (sito: chiede il permesso; app: solo se già concesso).
  useEffect(() => {
    if (!mapReady || !shouldLocateOnOpen) return
    let cancelled = false
    Promise.resolve()
      .then(() => shouldLocateOnOpen())
      .then((granted) => {
        if (!cancelled && granted) void locate()
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [mapReady, shouldLocateOnOpen, locate])

  // Cambio di carburante o servizio: i prezzi caricati non valgono più.
  useEffect(() => {
    const previous = fuelSelectionRef.current
    fuelSelectionRef.current = fuelSelection
    if (previous.fuelType === fuelSelection.fuelType && previous.isSelf === fuelSelection.isSelf) return

    requestIdRef.current += 1
    selectStation(null)
    stationsRef.current.clear()
    fetchedAreasRef.current = []
    for (const entry of markersRef.current.values()) entry.marker.remove()
    markersRef.current.clear()
    if (mapRef.current) void refresh()
  }, [fuelSelection, refresh, selectStation])

  // Il contenitore cambia dimensione (rotazione, layout): MapLibre va avvisato.
  useEffect(() => {
    const container = containerRef.current
    if (!container || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      try {
        mapRef.current?.resize()
      } catch {
        // Mappa non ancora pronta.
      }
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  const fuelLabel = `${SUPPORTED_FUEL_TYPE_LABELS[fuelSelection.fuelType]} ${fuelSelection.isSelf ? 'Self' : 'Servito'}`

  let statusMessage: string | null = null
  let statusTone: 'neutral' | 'error' = 'neutral'
  if (mapFailed) {
    statusMessage = 'La mappa non si è caricata. Il calcolo funziona comunque.'
    statusTone = 'error'
  } else if (!mapReady || status === 'starting') {
    statusMessage = 'Carico la mappa…'
  } else if (locateError) {
    statusMessage = locateError
    statusTone = 'error'
  } else if (status === 'zoomed-out') {
    statusMessage = 'Avvicina la mappa o tocca “La mia posizione” per vedere i prezzi'
  } else if (status === 'loading') {
    statusMessage = 'Carico i prezzi…'
  } else if (status === 'empty') {
    statusMessage = `Nessun distributore con ${fuelLabel} in quest'area`
  } else if (status === 'error') {
    statusMessage = 'Prezzi non disponibili ora. Sposta la mappa per riprovare.'
    statusTone = 'error'
  }

  return (
    <div
      className="price-map"
      style={{ '--price-map-bottom-inset': `${bottomInset}px` } as CSSProperties}
    >
      <div
        ref={containerRef}
        aria-label={`Mappa dei prezzi ${fuelLabel} dei distributori`}
        className="rifornio-price-map price-map__canvas"
      />

      <p className="price-map__fuel">{fuelLabel}</p>

      {statusMessage ? (
        <div className="price-map__status-row">
          <StatusPill tone={statusTone}>{statusMessage}</StatusPill>
          {status === 'empty' && nearbyView !== null && !locateError ? (
            <button
              type="button"
              className="price-map__nearby"
              onClick={() => {
                if (mapRef.current) showNearbyView(mapRef.current, nearbyView)
              }}
            >
              Mostra i più vicini
            </button>
          ) : null}
        </div>
      ) : null}

      {selectedStation ? (
        <SelectedStationCard
          station={selectedStation}
          actions={renderStationActions(selectedStation)}
          onClose={() => selectStation(null)}
        />
      ) : mapReady ? (
        <button
          type="button"
          onClick={() => void locate()}
          disabled={isLocating}
          aria-busy={isLocating}
          className="price-map__locate"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          >
            <circle cx="12" cy="12" r="3.5" fill="currentColor" stroke="none" />
            <circle cx="12" cy="12" r="7.5" />
            <path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3" />
          </svg>
          {isLocating ? 'Cerco la posizione…' : 'La mia posizione'}
        </button>
      ) : null}
    </div>
  )
}
