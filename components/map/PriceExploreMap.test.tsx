// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchNearbyStations } from '../../lib/api/rifornioApiClient'
import { loadMapLibre } from './maplibre'
import {
  PriceExploreMap,
  distanceMeters,
  getCoveredRadius,
  getFetchedArea,
  getViewToShowNearby,
  hasValidPrice,
  isAreaCovered,
} from './PriceExploreMap'
import { PriceExploreMapCard, shouldLocateBrowserOnOpen } from './PriceExploreMapCard'
import { ResultsMapProvider } from './ResultsMapContext'

vi.mock('../../lib/api/rifornioApiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api/rifornioApiClient')>()),
  fetchNearbyStations: vi.fn(),
}))
vi.mock('./maplibre', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./maplibre')>()),
  loadMapLibre: vi.fn().mockResolvedValue(null),
}))

const milan = { latitude: 45.4642, longitude: 9.19 }

function station(overrides: Partial<Parameters<typeof hasValidPrice>[0]> = {}) {
  return {
    id: 1,
    mimitId: 1,
    name: 'Q8 Saronno',
    brand: 'Q8',
    address: null,
    city: 'Saronno',
    province: 'VA',
    latitude: 45.62,
    longitude: 9.03,
    distanceMeters: 1_000,
    fuelPrice: 1.789,
    communicatedAt: null,
    ...overrides,
  }
}

describe('PriceExploreMap helpers', () => {
  afterEach(() => cleanup())

  it('measures distances on the globe', () => {
    // Milano Duomo → Milano Centrale ≈ 2,3 km
    const distance = distanceMeters(milan, { latitude: 45.4856, longitude: 9.2043 })
    expect(distance).toBeGreaterThan(2_400)
    expect(distance).toBeLessThan(2_800)
  })

  it('treats a complete response as covering the whole requested radius', () => {
    expect(getCoveredRadius(5_000, [station({ distanceMeters: 1_200 })], 100)).toBe(5_000)
  })

  it('limits coverage to the farthest station when the response hit the limit', () => {
    const full = [
      station({ distanceMeters: 800 }),
      station({ id: 2, distanceMeters: 2_100 }),
    ]
    expect(getCoveredRadius(5_000, full, 2)).toBe(2_100)
  })

  it('skips a request only when the visible area lies inside a loaded one', () => {
    const areas = [{ ...milan, coveredRadiusMeters: 5_000 }]
    expect(isAreaCovered(milan, 3_000, areas)).toBe(true)
    expect(isAreaCovered({ latitude: 45.49, longitude: 9.19 }, 3_000, areas)).toBe(false)
    expect(isAreaCovered(milan, 6_000, areas)).toBe(false)
  })

  it('asks for a denser sample when zooming well inside a sampled area', () => {
    const areas = [{ ...milan, coveredRadiusMeters: 8_000, sampledRadiusMeters: 8_000 }]
    expect(isAreaCovered(milan, 7_000, areas)).toBe(true)
    expect(isAreaCovered(milan, 5_000, areas)).toBe(false)
    expect(isAreaCovered(milan, 4_000, [...areas, { ...milan, coveredRadiusMeters: 4_000 }])).toBe(true)
  })

  it('builds the loaded area from a spread or a legacy response', () => {
    const stations = [station({ distanceMeters: 800 }), station({ id: 2, distanceMeters: 2_100 })]

    expect(getFetchedArea(milan, 8_000, { stations, complete: false, coveredRadiusMeters: 8_000 }, 2)).toEqual({
      ...milan,
      coveredRadiusMeters: 8_000,
      sampledRadiusMeters: 8_000,
    })
    expect(getFetchedArea(milan, 8_000, { stations, complete: true, coveredRadiusMeters: 8_000 }, 2)).toEqual({
      ...milan,
      coveredRadiusMeters: 8_000,
    })
    // Server senza spread: i più vicini, coperti fino al più lontano.
    expect(getFetchedArea(milan, 8_000, { stations }, 2)).toEqual({ ...milan, coveredRadiusMeters: 2_100 })
  })

  it('shows only stations with a real price', () => {
    expect(hasValidPrice(station())).toBe(true)
    expect(hasValidPrice(station({ fuelPrice: null }))).toBe(false)
    expect(hasValidPrice(station({ fuelPrice: 0 }))).toBe(false)
  })

  it('renders the card shell with the explanation even before the map can start', () => {
    render(
      <ResultsMapProvider>
        <PriceExploreMapCard />
      </ResultsMapProvider>,
    )

    expect(screen.getByRole('heading', { name: 'Prezzi dei distributori' })).toBeTruthy()
    expect(screen.getByText(/Il prezzo più basso non è sempre il più conveniente/)).toBeTruthy()
  })
})

describe('shouldLocateBrowserOnOpen', () => {
  afterEach(() => vi.unstubAllGlobals())

  function stubNavigator(state: PermissionState | null, geolocation = true) {
    vi.stubGlobal('navigator', {
      ...(geolocation ? { geolocation: {} } : {}),
      ...(state
        ? { permissions: { query: vi.fn().mockResolvedValue({ state }) } }
        : {}),
    })
  }

  it('asks on open when the permission is still to be decided or already granted', async () => {
    stubNavigator('prompt')
    expect(await shouldLocateBrowserOnOpen()).toBe(true)
    stubNavigator('granted')
    expect(await shouldLocateBrowserOnOpen()).toBe(true)
  })

  it('does not ask again on every visit when the permission was denied', async () => {
    stubNavigator('denied')
    expect(await shouldLocateBrowserOnOpen()).toBe(false)
  })

  it('asks when the Permissions API is missing, never without geolocation', async () => {
    stubNavigator(null)
    expect(await shouldLocateBrowserOnOpen()).toBe(true)
    stubNavigator('prompt', false)
    expect(await shouldLocateBrowserOnOpen()).toBe(false)
  })
})

// Gressoney-Saint-Jean: l'unico distributore della valle è 6 km più a nord,
// fuori dalla vista con cui si apre la mappa.
const gressoney = { latitude: 45.7755, longitude: 7.8265 }
const laTrinite = { latitude: 45.82941, longitude: 7.82416 }

describe('getViewToShowNearby', () => {
  const view = {
    center: gressoney,
    northEast: { latitude: 45.795, longitude: 7.85 },
    width: 500,
    height: 590,
    zoom: 13,
    bottomInset: 0,
  }

  it('zooms out just enough to show a station outside the edge', () => {
    const { center, zoom } = getViewToShowNearby(view, [laTrinite])!
    expect(center).toEqual(gressoney)
    expect(zoom).toBeGreaterThan(10.5)
    expect(zoom).toBeLessThan(11.5)
  })

  it('zooms out more when a panel covers the bottom of the map', () => {
    const south = { latitude: 45.73, longitude: 7.8265 }
    const free = getViewToShowNearby(view, [south])!.zoom
    expect(getViewToShowNearby({ ...view, bottomInset: 120 }, [south])!.zoom).toBeLessThan(free)
  })

  it('never zooms out beyond the area where prices are loaded', () => {
    const far = { latitude: 46.15, longitude: 7.8265 }
    const radius = distanceMeters(view.center, view.northEast)
    const { zoom } = getViewToShowNearby(view, [laTrinite, far])!
    expect(radius * 2 ** (view.zoom - zoom)).toBeLessThan(20_000)
    expect(getViewToShowNearby(view, [far])).toBeNull()
    expect(getViewToShowNearby(view, [])).toBeNull()
  })

  it('moves halfway to the nearest station when a narrow screen cannot show it', () => {
    // Da Gaby il più vicino è 11 km a ovest: su un telefono non entra a lato.
    const gaby = { latitude: 45.7105, longitude: 7.8815 }
    const west = { latitude: 45.71612, longitude: 7.73699 }
    const phone = {
      center: gaby,
      northEast: { latitude: 45.7245, longitude: 7.8975 },
      width: 375,
      height: 470,
      zoom: 13,
      bottomInset: 28,
    }
    const next = getViewToShowNearby(phone, [west])!
    const halfLongitude = (7.8975 - 7.8815) * 2 ** (13 - next.zoom)

    expect(next.center.longitude).toBeCloseTo((gaby.longitude + west.longitude) / 2, 5)
    expect(Math.abs(west.longitude - next.center.longitude)).toBeLessThan(halfLongitude)
    expect(Math.abs(gaby.longitude - next.center.longitude)).toBeLessThan(halfLongitude)
  })
})

describe('PriceExploreMap with no station in view', () => {
  /** Mappa finta: vista di ±0,0195° × ±0,0235° a zoom 13, che raddoppia a ogni livello. */
  class FakeMap {
    center: [number, number]
    zoom: number
    listeners = new Map<string, (() => void)[]>()

    constructor(options: { center: [number, number]; zoom: number }) {
      this.center = options.center
      this.zoom = options.zoom
      maps.push(this)
      setTimeout(() => this.emit('load'), 0)
    }
    emit(event: string) {
      for (const listener of this.listeners.get(event) ?? []) listener()
    }
    on(event: string, listener: () => void) {
      this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener])
    }
    move(options: { center?: [number, number]; zoom?: number }) {
      this.center = options.center ?? this.center
      this.zoom = options.zoom ?? this.zoom
      this.emit('moveend')
    }
    flyTo = this.move
    easeTo = vi.fn(this.move)
    getCenter() {
      return { lng: this.center[0], lat: this.center[1] }
    }
    getZoom() {
      return this.zoom
    }
    getBounds() {
      const scale = 2 ** (13 - this.zoom)
      const [lng, lat] = this.center
      return {
        getNorthEast: () => ({ lng: lng + 0.0235 * scale, lat: lat + 0.0195 * scale }),
        contains: ([x, y]: [number, number]) =>
          Math.abs(x - lng) <= 0.0235 * scale && Math.abs(y - lat) <= 0.0195 * scale,
      }
    }
    isMoving() {
      return false
    }
    getStyle() {
      return undefined
    }
    addControl() {}
    resize() {}
    remove() {}
  }

  class FakeMarker {
    setLngLat() {
      return this
    }
    addTo() {
      return this
    }
    remove() {}
  }

  const maps: FakeMap[] = []

  beforeEach(() => {
    maps.length = 0
    vi.mocked(loadMapLibre).mockResolvedValue({
      Map: FakeMap,
      Marker: FakeMarker,
      NavigationControl: class {},
    } as never)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(500)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(590)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.mocked(loadMapLibre).mockResolvedValue(null)
    vi.mocked(fetchNearbyStations).mockReset()
  })

  function respondWith(stations: { latitude: number; longitude: number }[]) {
    vi.mocked(fetchNearbyStations).mockImplementation(async (request) => {
      const found = stations
        .map((position, index) =>
          station({ ...position, id: index + 1, distanceMeters: distanceMeters(request, position) }),
        )
        .filter((entry) => entry.distanceMeters <= request.radius)
      return {
        stations: found,
        ...(request.spread ? { complete: true, coveredRadiusMeters: request.radius } : {}),
      }
    })
  }

  function renderMap(locateOnOpen: boolean) {
    render(
      <PriceExploreMap
        fuelSelection={{ fuelType: 'Benzina', isSelf: true }}
        locate={async () => gressoney}
        shouldLocateOnOpen={async () => locateOnOpen}
        renderStationActions={() => null}
      />,
    )
  }

  function isVisible(map: FakeMap) {
    return map.getBounds().contains([laTrinite.longitude, laTrinite.latitude])
  }

  it('zooms out by itself after centering on the position', async () => {
    respondWith([laTrinite])
    renderMap(true)

    await waitFor(() => expect(maps[0].easeTo).toHaveBeenCalledTimes(1), { timeout: 3_000 })
    expect(isVisible(maps[0])).toBe(true)
    await waitFor(() => expect(screen.queryByText(/Nessun distributore|Carico/)).toBeNull())
    expect(maps[0].easeTo).toHaveBeenCalledTimes(1)
    expect(maps[0].center).toEqual([gressoney.longitude, gressoney.latitude])
  })

  it('offers the nearest stations instead of moving a map the user panned', async () => {
    respondWith([laTrinite])
    renderMap(false)
    await waitFor(() => expect(maps[0]?.listeners.has('moveend')).toBe(true))
    act(() => maps[0].move({ center: [gressoney.longitude, gressoney.latitude], zoom: 13 }))

    const button = await screen.findByRole('button', { name: 'Mostra i più vicini' }, { timeout: 3_000 })
    expect(screen.getByText("Nessun distributore con Benzina Self in quest'area")).toBeTruthy()
    expect(maps[0].easeTo).not.toHaveBeenCalled()

    fireEvent.click(button)
    expect(isVisible(maps[0])).toBe(true)
    await waitFor(() => expect(screen.queryByText(/Nessun distributore/)).toBeNull())

    // Zona vuota ma già caricata: l'avviso compare lo stesso.
    act(() => maps[0].move({ zoom: 13 }))
    expect(
      await screen.findByRole('button', { name: 'Mostra i più vicini' }, { timeout: 3_000 }),
    ).toBeTruthy()
  })

  it('only says there are none when the surroundings are empty too', async () => {
    respondWith([])
    renderMap(true)

    expect(await screen.findByText(/Nessun distributore/, undefined, { timeout: 3_000 })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Mostra i più vicini' })).toBeNull()
    expect(maps[0].easeTo).not.toHaveBeenCalled()
  })
})
