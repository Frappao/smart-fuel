import { describe, expect, it } from 'vitest'

import { type LiveStation, mapLiveStations } from './mapLiveStations'

// Forma di una risposta vera di POST /ospzApi/search/area (3/12/2026), ridotta.
const sodifa: LiveStation = {
  id: 22075,
  insertDate: '2026-12-03T09:47:19+01:00',
  fuels: [
    { price: 1.874, name: 'Benzina', isSelf: true },
    { price: 2.164, name: 'Gasolio', isSelf: true },
    { price: 2.044, name: 'Benzina', isSelf: false },
  ],
}

const NOW = new Date('2026-12-03T09:00:00Z') // 10:00 in Italia

describe('mapLiveStations', () => {
  it('maps every fuel with the station date as Italian wall clock', () => {
    const result = mapLiveStations([sodifa], { since: null, now: NOW })

    expect(result.stations).toBe(1)
    expect(result.rows).toEqual([
      { mimitId: 22075, fuelType: 'Benzina', price: 1.874, isSelf: true, communicatedAt: '2026-12-03T09:47:19' },
      { mimitId: 22075, fuelType: 'Gasolio', price: 2.164, isSelf: true, communicatedAt: '2026-12-03T09:47:19' },
      { mimitId: 22075, fuelType: 'Benzina', price: 2.044, isSelf: false, communicatedAt: '2026-12-03T09:47:19' },
    ])
  })

  it('keeps only stations that communicated after since', () => {
    const older: LiveStation = { ...sodifa, id: 1, insertDate: '2026-12-02T18:00:00+01:00' }
    const result = mapLiveStations([sodifa, older], { since: '2026-12-03T08:00:00', now: NOW })

    expect(result.stations).toBe(1)
    expect(result.rows.every((row) => row.mimitId === 22075)).toBe(true)
  })

  it('treats since as exclusive', () => {
    const result = mapLiveStations([sodifa], { since: '2026-12-03T09:47:19', now: NOW })

    expect(result.rows).toEqual([])
  })

  it('discards dates too far in the future', () => {
    const future: LiveStation = { ...sodifa, insertDate: '2026-12-03T11:00:00+01:00' }
    const nearFuture: LiveStation = { ...sodifa, id: 2, insertDate: '2026-12-03T10:10:00+01:00' }
    const result = mapLiveStations([future, nearFuture], { since: null, now: NOW })

    expect(result.rows.map((row) => row.mimitId)).toEqual([2, 2, 2])
  })

  it('discards invalid prices, fuels and stations', () => {
    const result = mapLiveStations(
      [
        {
          id: 3,
          insertDate: '2026-12-03T09:00:00+01:00',
          fuels: [
            { price: 0, name: 'Benzina', isSelf: true },
            { price: Number.NaN, name: 'Gasolio', isSelf: true },
            { price: 1.5, name: '  ', isSelf: true },
            { price: 0.799, name: 'GPL', isSelf: false },
          ],
        },
        { id: 4, insertDate: null, fuels: sodifa.fuels },
        { id: 0, insertDate: sodifa.insertDate, fuels: sodifa.fuels },
        { id: 5, insertDate: sodifa.insertDate, fuels: null },
      ],
      { since: null, now: NOW },
    )

    expect(result.rows).toEqual([
      { mimitId: 3, fuelType: 'GPL', price: 0.799, isSelf: false, communicatedAt: '2026-12-03T09:00:00' },
    ])
    expect(result.stations).toBe(1)
  })

  it('keeps the last row for a duplicated fuel name, like the CSV', () => {
    const result = mapLiveStations(
      [
        {
          id: 6,
          insertDate: '2026-12-03T09:00:00+01:00',
          fuels: [
            { price: 2.1, name: 'HVO', isSelf: true },
            { price: 2.2, name: 'HVO', isSelf: true },
          ],
        },
      ],
      { since: null, now: NOW },
    )

    expect(result.rows).toEqual([
      { mimitId: 6, fuelType: 'HVO', price: 2.2, isSelf: true, communicatedAt: '2026-12-03T09:00:00' },
    ])
  })
})
