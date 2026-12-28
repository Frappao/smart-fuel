import { calculateConvenience } from './calculateConvenience'

interface BreakEvenInput {
  /** Prezzo del distributore in cui si è già, €/L. */
  referencePricePerLiter: number
  /** Prezzo del distributore da raggiungere, €/L. */
  pricePerLiter: number
  refuelAmount: number
  consumptionLitersPer100Km: number
}

/**
 * Strada massima, solo andata, entro cui conviene lasciare il distributore in
 * cui si è già per uno più economico e poi tornare. Oltre, i litri netti sono
 * meno di quelli che si comprano restando fermi. Zero se il prezzo non è più basso.
 */
export function breakEvenOneWayKm({
  referencePricePerLiter,
  pricePerLiter,
  refuelAmount,
  consumptionLitersPer100Km,
}: BreakEvenInput): number {
  const netLitersAt = (travelDistanceKm: number) =>
    calculateConvenience({ pricePerLiter, refuelAmount, travelDistanceKm, consumptionLitersPer100Km }).netFuelLiters

  const extraLiters = netLitersAt(0) - refuelAmount / referencePricePerLiter
  if (extraLiters <= 0) return 0

  // I litri netti calano in modo lineare con i km.
  const litersPerKm = netLitersAt(0) - netLitersAt(1)
  return extraLiters / litersPerKm / 2
}
