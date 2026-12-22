/**
 * Costo d'uso dell'auto che cresce con i km, escluso il carburante: gomme e
 * manutenzione/riparazioni. Senza questa voce un distributore a 20 km
 * vincerebbe per pochi centesimi di carburante, mentre la strada in più
 * consuma gomme e officina per qualche euro.
 *
 * Valore: tabella ACI "Limiti di deducibilità fiscale … costo medio di
 * percorrenza", autovettura a benzina 17 CVF, costi proporzionali alla
 * percorrenza: pneumatici 0,0165 €/km + manutenzione e riparazioni
 * 0,0682 €/km. Quota capitale (svalutazione) e carburante esclusi.
 * Ricontrollare a ogni nuova tabella ACI (marzo e settembre).
 */
export const VEHICLE_USAGE_COST = {
  tyresEurosPerKm: 0.0165,
  maintenanceEurosPerKm: 0.0682,
  sourceLabel: 'ACI, costo medio di percorrenza (settembre 2026)',
  sourceUrl: 'https://costikm.aci.it/page/deducibilita/dedu-settembre-2026',
  checkedOn: '2026-12-05',
} as const

export const VEHICLE_USAGE_COST_EUROS_PER_KM =
  VEHICLE_USAGE_COST.tyresEurosPerKm + VEHICLE_USAGE_COST.maintenanceEurosPerKm
