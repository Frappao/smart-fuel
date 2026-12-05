// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  distanceMeters,
  getCoveredRadius,
  getFetchedArea,
  hasValidPrice,
  isAreaCovered,
} from './PriceExploreMap'
import { PriceExploreMapCard, shouldLocateBrowserOnOpen } from './PriceExploreMapCard'
import { ResultsMapProvider } from './ResultsMapContext'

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
