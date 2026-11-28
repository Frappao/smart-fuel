// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import {
  distanceMeters,
  getCoveredRadius,
  hasValidPrice,
  isAreaCovered,
} from './PriceExploreMap'
import { PriceExploreMapCard } from './PriceExploreMapCard'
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
