import { describe, expect, it } from 'vitest'

import { spreadStations } from './spreadStations'

const center = { latitude: 41.9, longitude: 12.5 }

function station(id: number, latitude: number, longitude: number, distanceMeters: number) {
  return { id, latitude, longitude, distanceMeters }
}

describe('spreadStations', () => {
  it('returns everything when under the limit', () => {
    const stations = [station(1, 41.9, 12.5, 0), station(2, 41.91, 12.5, 1_100)]

    expect(spreadStations(stations, center, 5_000, 10)).toBe(stations)
  })

  it('covers the whole area instead of only the centre', () => {
    // 50 impianti ammassati al centro e 4 in periferia, ordinati per distanza.
    const dense = Array.from({ length: 50 }, (_, index) =>
      station(index + 1, 41.9 + index * 0.00001, 12.5, index * 1),
    )
    const outskirts = [
      station(101, 41.96, 12.5, 6_600),
      station(102, 41.84, 12.5, 6_700),
      station(103, 41.9, 12.58, 6_800),
      station(104, 41.9, 12.42, 6_900),
    ]

    const picked = spreadStations([...dense, ...outskirts], center, 8_000, 9)
    const ids = picked.map((s) => s.id)

    expect(picked).toHaveLength(9)
    expect(ids).toEqual(expect.arrayContaining([101, 102, 103, 104]))
    // Il centro resta rappresentato, a partire dal più vicino.
    expect(ids[0]).toBe(1)
    // Ordine per distanza conservato.
    expect(picked.map((s) => s.distanceMeters)).toEqual([...picked.map((s) => s.distanceMeters)].sort((a, b) => a - b))
  })

  it('fills the limit with more stations per cell when cells run out', () => {
    const stations = Array.from({ length: 30 }, (_, index) => station(index + 1, 41.9, 12.5, index))

    expect(spreadStations(stations, center, 5_000, 12).map((s) => s.id)).toEqual(
      Array.from({ length: 12 }, (_, index) => index + 1),
    )
  })
})
