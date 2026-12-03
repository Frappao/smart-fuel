/**
 * Ultimi valori del form elettrico, ricordati solo su questo dispositivo
 * (localStorage), come per il form di rifornimento. Non vengono mai inviati
 * al server se non come parametri della ricerca.
 */
export type MinPowerKw = 0 | 22 | 50 | 150
export type ChargingConnector = 'all' | 'CCS2' | 'Type2' | 'CHAdeMO'

export interface ChargingPreferences {
  chargeAmount: string
  consumption: string
  userPrice: string
  minPowerKw: MinPowerKw
  connector: ChargingConnector
  onlyAvailable: boolean
}

export const CHARGING_PREFERENCES_STORAGE_KEY = 'rifornio_ev_preferences_v1'

const MAX_FIELD_LENGTH = 12
const MIN_POWER_VALUES: readonly MinPowerKw[] = [0, 22, 50, 150]
const CONNECTOR_VALUES: readonly ChargingConnector[] = ['all', 'CCS2', 'Type2', 'CHAdeMO']

function readField(value: unknown): string | null {
  return typeof value === 'string' && value.length <= MAX_FIELD_LENGTH ? value : null
}

export function loadChargingPreferences(): Partial<ChargingPreferences> | null {
  try {
    const raw = window.localStorage.getItem(CHARGING_PREFERENCES_STORAGE_KEY)
    if (!raw) return null

    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null

    const data = parsed as Record<string, unknown>
    const preferences: Partial<ChargingPreferences> = {}

    const chargeAmount = readField(data.chargeAmount)
    if (chargeAmount !== null) preferences.chargeAmount = chargeAmount
    const consumption = readField(data.consumption)
    if (consumption !== null) preferences.consumption = consumption
    const userPrice = readField(data.userPrice)
    if (userPrice !== null) preferences.userPrice = userPrice
    if (MIN_POWER_VALUES.includes(data.minPowerKw as MinPowerKw)) {
      preferences.minPowerKw = data.minPowerKw as MinPowerKw
    }
    if (CONNECTOR_VALUES.includes(data.connector as ChargingConnector)) {
      preferences.connector = data.connector as ChargingConnector
    }
    if (typeof data.onlyAvailable === 'boolean') preferences.onlyAvailable = data.onlyAvailable

    return preferences
  } catch {
    // localStorage non disponibile (navigazione privata) o JSON corrotto.
    return null
  }
}

export function saveChargingPreferences(preferences: ChargingPreferences): void {
  try {
    window.localStorage.setItem(CHARGING_PREFERENCES_STORAGE_KEY, JSON.stringify(preferences))
  } catch {
    // Ignora: il form funziona anche senza memoria.
  }
}
