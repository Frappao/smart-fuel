// @vitest-environment jsdom

import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, test } from 'vitest'
import { NearbyAlternatives } from './NearbyAlternatives'
import { compareAlternatives, type CheaperStation } from '../../lib/stations/nearbyAlternatives'

const reference = { name: '3435', brand: 'Tamoil', price: 1.869, latitude: 45, longitude: 9 }
const near = (id: number, distanceMeters: number): CheaperStation => ({
  id,
  name: 'STAROIL',
  brand: null,
  address: `VIA ROMA ${id}`,
  city: 'BRONI',
  province: 'PV',
  price: 1.769,
  distanceMeters,
})

function textFor(stations: CheaperStation[]) {
  const { container } = render(
    <NearbyAlternatives cityName="Cigognola" fuels={[compareAlternatives('Benzina', reference, stations)]} />,
  )
  return container.textContent?.replace(/\s+/g, ' ') ?? ''
}

describe('NearbyAlternatives', () => {
  afterEach(cleanup)

  test('renders nothing without data', () => {
    const { container } = render(<NearbyAlternatives cityName="Cigognola" fuels={[]} />)
    expect(container.innerHTML).toBe('')
  })

  test('says to stay when nobody is cheaper, using the brand for numeric names', () => {
    expect(textFor([])).toContain('Entro 15 km nessuno costa meno di Tamoil, il più economico di Cigognola (1,869 €/L)')
  })

  test('says no when the only cheaper station is too far', () => {
    const text = textFor([near(1, 9_000)])
    expect(text).toContain('un distributore costa meno')
    expect(text).toContain('non conviene andarci')
    expect(text).toContain("9,0 km in linea d'aria, il limite è 6,7 km")
  })

  test('shows the maximum road when a station can be worth it', () => {
    const text = textFor([near(1, 4_000), near(2, 9_000)])
    expect(text).toContain('Solo uno può convenire')
    expect(text).toContain('Conviene entro 6,7 km di strada')
    expect(text).toContain('10,0 centesimi in meno')
  })
})
