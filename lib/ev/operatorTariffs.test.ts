import { describe, expect, it } from 'vitest'

import {
  getEvsePartyId,
  getListPrice,
  getListPrices,
  getOperatorTariffForEvse,
  OPERATOR_TARIFFS,
  POWER_BANDS,
  type PowerBand,
} from './operatorTariffs'

function band(id: string): PowerBand {
  const found = POWER_BANDS.find((candidate) => candidate.id === id)
  if (!found) throw new Error(`Unknown band ${id}`)
  return found
}

// 3 dicembre 2026: ora solare, Roma = UTC+1.
const noonInRome = new Date('2026-12-03T11:00:00Z')
const nightInRome = new Date('2026-12-03T20:30:00Z')
const earlyMorningInRome = new Date('2026-12-03T05:30:00Z')
const sevenInRome = new Date('2026-12-03T06:00:00Z')

describe('getEvsePartyId', () => {
  it('reads country and operator from eMI3 codes with or without separators', () => {
    expect(getEvsePartyId('IT*ENX*E123*1')).toBe('ITENX')
    expect(getEvsePartyId('ITREPE21BZ0800A*1*1')).toBe('ITREP')
    expect(getEvsePartyId('it*pln*ee000013*2')).toBe('ITPLN')
    expect(getEvsePartyId('A*1')).toBeNull()
  })
})

describe('getListPrice', () => {
  it('maps power bands to the Enel X Way tiers, with the night price from 20:00 to 6:59', () => {
    expect(getListPrice('IT*ENX*E1*1', band('upTo22'), noonInRome)).toEqual({ pricePerKWh: 0.73, tariffId: 'enel-x-way' })
    expect(getListPrice('IT*ENX*E1*1', band('upTo43'), noonInRome)?.pricePerKWh).toBe(0.73)
    expect(getListPrice('IT*ENX*E1*1', band('below75'), noonInRome)?.pricePerKWh).toBe(0.79)
    expect(getListPrice('IT*ENX*E1*1', band('below100'), noonInRome)?.pricePerKWh).toBe(0.79)
    expect(getListPrice('IT*ENX*E1*1', band('below150'), noonInRome)?.pricePerKWh).toBe(0.82)
    expect(getListPrice('IT*ENX*E1*1', band('upTo22'), nightInRome)?.pricePerKWh).toBe(0.57)
    expect(getListPrice('IT*ENX*E1*1', band('below75'), earlyMorningInRome)?.pricePerKWh).toBe(0.63)
    expect(getListPrice('IT*ENX*E1*1', band('upTo22'), sevenInRome)?.pricePerKWh).toBe(0.73)
    // HPC: stesso prezzo di notte.
    expect(getListPrice('IT*ENX*E1*1', band('from150'), nightInRome)?.pricePerKWh).toBe(0.82)
  })

  it('maps power bands to the Plenitude tiers', () => {
    expect(getListPrice('IT*PLN*E1*1', band('upTo22'), noonInRome)).toEqual({ pricePerKWh: 0.65, tariffId: 'plenitude' })
    expect(getListPrice('IT*PLN*E1*1', band('upTo43'), noonInRome)?.pricePerKWh).toBe(0.85)
    expect(getListPrice('IT*PLN*E1*1', band('below75'), noonInRome)?.pricePerKWh).toBe(0.85)
    expect(getListPrice('IT*PLN*E1*1', band('below100'), nightInRome)?.pricePerKWh).toBe(0.9)
    expect(getListPrice('IT*BEC*E1*1', band('from150'), noonInRome)?.pricePerKWh).toBe(0.9)
  })

  it('has no price for unknown operators or points without a power band', () => {
    expect(getListPrice('IT*AM2*E1*1', band('upTo22'), noonInRome)).toBeNull()
    expect(getListPrice('IT*ENX*E1*1', undefined, noonInRome)).toBeNull()
    expect(getOperatorTariffForEvse('IT*TSL*E1*1')).toBeNull()
  })

  it('prices a batch of points', () => {
    const prices = getListPrices(
      ['IT*ENX*E1*1', 'IT*ENX*E1*2', 'IT*ATE*E1*1'],
      new Map([
        ['IT*ENX*E1*1', band('below150')],
        ['IT*ATE*E1*1', band('from150')],
      ]),
      noonInRome,
    )

    expect([...prices]).toEqual([['IT*ENX*E1*1', { pricePerKWh: 0.82, tariffId: 'enel-x-way' }]])
  })
})

describe('listino data', () => {
  it('has contiguous power bands covering 0-450 kW', () => {
    expect(POWER_BANDS[0].minKw).toBe(0)
    expect(POWER_BANDS.at(-1)?.maxKw).toBe(450)
    for (let index = 1; index < POWER_BANDS.length; index += 1) {
      expect(POWER_BANDS[index].minKw).toBeGreaterThan(POWER_BANDS[index - 1].maxKw)
      expect(POWER_BANDS[index].minKw - POWER_BANDS[index - 1].maxKw).toBeLessThanOrEqual(0.001 + 1e-9)
    }
  })

  it('every tariff has an official source, a check date and a last open-ended tier', () => {
    const partyIds = OPERATOR_TARIFFS.flatMap((tariff) => tariff.partyIds)

    expect(new Set(partyIds).size).toBe(partyIds.length)
    for (const tariff of OPERATOR_TARIFFS) {
      expect(tariff.sourceUrl).toMatch(/^https:\/\//)
      expect(tariff.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(tariff.tiers.at(-1)?.maxKw).toBeNull()
      for (const tier of tariff.tiers) {
        expect(tier.pricePerKWh).toBeGreaterThan(0.2)
        expect(tier.pricePerKWh).toBeLessThan(1.5)
      }
    }
  })
})
