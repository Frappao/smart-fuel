import { describe, expect, it } from 'vitest'

import { calculateConvenience } from './calculateConvenience'

describe('calculateConvenience', () => {
  it('calcola il carburante acquistato, consumato e netto', () => {
    const result = calculateConvenience({
      pricePerLiter: 1.7,
      refuelAmount: 30,
      travelDistanceKm: 12,
      consumptionLitersPer100Km: 6.5,
    })

    expect(result.litersPurchased).toBeCloseTo(17.647, 3)
    expect(result.travelFuelLiters).toBeCloseTo(0.78, 2)
    // Gomme e manutenzione ACI: 12 km × 0,0847 €/km = 1,0164 € = 0,598 L a 1,70 €/L
    expect(result.usageCostEuros).toBeCloseTo(1.0164, 4)
    expect(result.usageCostLiters).toBeCloseTo(0.5979, 4)
    expect(result.netFuelLiters).toBeCloseTo(16.269, 3)
  })

  it('senza costo d\'uso restano solo carburante acquistato e consumato', () => {
    const result = calculateConvenience({
      pricePerLiter: 1.7,
      refuelAmount: 30,
      travelDistanceKm: 12,
      consumptionLitersPer100Km: 6.5,
      usageCostEurosPerKm: 0,
    })

    expect(result.usageCostEuros).toBe(0)
    expect(result.netFuelLiters).toBeCloseTo(16.867, 3)
  })

  it('non manda 46 km lontano per 9 centesimi al litro in meno su 100 €', () => {
    // Caso reale (Saronno, 5/12/2026): Mariano Comense a 1,809 €/L e 46,7 km
    // A/R contro un distributore a 1,899 €/L e 1 km A/R, consumo 5,6 L/100 km.
    const far = calculateConvenience({
      pricePerLiter: 1.809,
      refuelAmount: 100,
      travelDistanceKm: 46.7,
      consumptionLitersPer100Km: 5.6,
    })
    const near = calculateConvenience({
      pricePerLiter: 1.899,
      refuelAmount: 100,
      travelDistanceKm: 1,
      consumptionLitersPer100Km: 5.6,
    })

    // Solo carburante il lontano vince di un soffio…
    expect(far.netFuelLiters + far.usageCostLiters).toBeGreaterThan(
      near.netFuelLiters + near.usageCostLiters,
    )
    // …ma con gomme e manutenzione vince quello vicino.
    expect(near.netFuelLiters).toBeGreaterThan(far.netFuelLiters)
  })

  it('restituisce come carburante netto tutto quello acquistato a distanza zero', () => {
    const result = calculateConvenience({
      pricePerLiter: 1.7,
      refuelAmount: 30,
      travelDistanceKm: 0,
      consumptionLitersPer100Km: 6.5,
    })

    expect(result.travelFuelLiters).toBe(0)
    expect(result.netFuelLiters).toBe(result.litersPurchased)
  })

  it('premia la stazione vicina per un piccolo rifornimento e quella economica per uno grande', () => {
    const consumptionLitersPer100Km = 6.5
    const nearbyExpensiveStation = {
      pricePerLiter: 1.8,
      travelDistanceKm: 4,
    }
    const fartherCheaperStation = {
      pricePerLiter: 1.7,
      travelDistanceKm: 20,
    }

    const nearbyWithSmallRefuel = calculateConvenience({
      ...nearbyExpensiveStation,
      refuelAmount: 10,
      consumptionLitersPer100Km,
    })
    const fartherWithSmallRefuel = calculateConvenience({
      ...fartherCheaperStation,
      refuelAmount: 10,
      consumptionLitersPer100Km,
    })
    const nearbyWithLargeRefuel = calculateConvenience({
      ...nearbyExpensiveStation,
      refuelAmount: 100,
      consumptionLitersPer100Km,
    })
    const fartherWithLargeRefuel = calculateConvenience({
      ...fartherCheaperStation,
      refuelAmount: 100,
      consumptionLitersPer100Km,
    })

    expect(nearbyWithSmallRefuel.netFuelLiters).toBeGreaterThan(
      fartherWithSmallRefuel.netFuelLiters,
    )
    expect(fartherWithLargeRefuel.netFuelLiters).toBeGreaterThan(
      nearbyWithLargeRefuel.netFuelLiters,
    )
  })
})
