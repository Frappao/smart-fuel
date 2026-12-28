import { describe, expect, it } from 'vitest'
import { createSuspiciousPriceCheck } from './suspiciousPrices'

function selfStations(fuelType: string, prices: number[]) {
  return prices.map((price) => ({ prices: [{ fuelType, price, isSelf: true }] }))
}

describe('createSuspiciousPriceCheck', () => {
  it('flags a price far below the town median (Gioia del Colle)', () => {
    const isSuspicious = createSuspiciousPriceCheck(
      'GIOIA DEL COLLE',
      selfStations('Gasolio', [1.679, 2.119, 2.119, 2.129, 2.139]),
    )
    expect(isSuspicious({ fuelType: 'Gasolio', price: 1.679, isSelf: true })).toBe(true)
    expect(isSuspicious({ fuelType: 'Gasolio', price: 2.119, isSelf: true })).toBe(false)
  })

  it('keeps a real discount within 12% of the median', () => {
    const isSuspicious = createSuspiciousPriceCheck('MILANO', selfStations('Gasolio', [1.949, 2.129, 2.129]))
    expect(isSuspicious({ fuelType: 'Gasolio', price: 1.949, isSelf: true })).toBe(false)
  })

  it('applies the self threshold to served prices and keeps fuels separate', () => {
    const isSuspicious = createSuspiciousPriceCheck('TORRE DEL GRECO', selfStations('Gasolio', [1.659, 2.059, 2.099]))
    expect(isSuspicious({ fuelType: 'Gasolio', price: 1.659, isSelf: false })).toBe(true)
    expect(isSuspicious({ fuelType: 'Benzina', price: 1.659, isSelf: true })).toBe(false)
  })

  it('does not judge with fewer than three prices', () => {
    const isSuspicious = createSuspiciousPriceCheck('CALVIZZANO', selfStations('Gasolio', [1.639, 2.099]))
    expect(isSuspicious({ fuelType: 'Gasolio', price: 1.639, isSelf: true })).toBe(false)
  })

  it('never flags LPG or tax-free Livigno', () => {
    const lpg = createSuspiciousPriceCheck('PONTEDERA', selfStations('GPL', [0.6, 0.799, 0.799]))
    expect(lpg({ fuelType: 'GPL', price: 0.6, isSelf: true })).toBe(false)
    const livigno = createSuspiciousPriceCheck('Livigno', selfStations('Benzina', [1.108, 1.493, 1.495]))
    expect(livigno({ fuelType: 'Benzina', price: 1.108, isSelf: true })).toBe(false)
  })
})
