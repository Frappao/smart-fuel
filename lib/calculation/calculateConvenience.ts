import { VEHICLE_USAGE_COST_EUROS_PER_KM } from './vehicleUsageCost'

export interface CalculateConvenienceInput {
  pricePerLiter: number
  refuelAmount: number
  travelDistanceKm: number
  consumptionLitersPer100Km: number
  /** Gomme e manutenzione in €/km (default: valore ACI, vehicleUsageCost.ts). */
  usageCostEurosPerKm?: number
}

export interface CalculateConvenienceOutput {
  litersPurchased: number
  travelFuelLiters: number
  /** Usura dell'auto (gomme e manutenzione) per la strada, in euro. */
  usageCostEuros: number
  /** La stessa usura in litri al prezzo del distributore. */
  usageCostLiters: number
  /** Litri acquistati meno carburante del viaggio e usura. */
  netFuelLiters: number
}

export function calculateConvenience({
  pricePerLiter,
  refuelAmount,
  travelDistanceKm,
  consumptionLitersPer100Km,
  usageCostEurosPerKm = VEHICLE_USAGE_COST_EUROS_PER_KM,
}: CalculateConvenienceInput): CalculateConvenienceOutput {
  const litersPurchased = refuelAmount / pricePerLiter
  const travelFuelLiters =
    (travelDistanceKm * consumptionLitersPer100Km) / 100
  const usageCostEuros = travelDistanceKm * usageCostEurosPerKm
  const usageCostLiters = usageCostEuros / pricePerLiter

  return {
    litersPurchased,
    travelFuelLiters,
    usageCostEuros,
    usageCostLiters,
    netFuelLiters: litersPurchased - travelFuelLiters - usageCostLiters,
  }
}
