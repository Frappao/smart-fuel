/**
 * La stessa idea di calculateConvenience applicata all'elettrico: vince la
 * colonnina che lascia più energia nella batteria dopo aver tolto quella
 * consumata per raggiungerla.
 *
 *   kWhPurchased    = chargeAmount / pricePerKWh
 *   travelEnergyKWh = travelDistanceKm * consumptionKWhPer100Km / 100
 *   netEnergyKWh    = kWhPurchased - travelEnergyKWh
 */
export interface CalculateChargingConvenienceInput {
  pricePerKWh: number
  chargeAmount: number
  travelDistanceKm: number
  consumptionKWhPer100Km: number
}

export interface CalculateChargingConvenienceOutput {
  kWhPurchased: number
  travelEnergyKWh: number
  netEnergyKWh: number
}

export function calculateChargingConvenience({
  pricePerKWh,
  chargeAmount,
  travelDistanceKm,
  consumptionKWhPer100Km,
}: CalculateChargingConvenienceInput): CalculateChargingConvenienceOutput {
  const kWhPurchased = chargeAmount / pricePerKWh
  const travelEnergyKWh = (travelDistanceKm * consumptionKWhPer100Km) / 100

  return {
    kWhPurchased,
    travelEnergyKWh,
    netEnergyKWh: kWhPurchased - travelEnergyKWh,
  }
}
