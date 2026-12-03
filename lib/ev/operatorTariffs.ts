/**
 * Listino degli operatori: il prezzo senza abbonamento (€/kWh) che i
 * principali operatori pubblicano sul loro sito, per fascia di potenza.
 * Serve per le colonnine che non hanno comunicato un prezzo alla PUN: in
 * Italia sono quasi tutte (3/12/2026: ~5% dei punti con prezzo PUN).
 *
 * Regole:
 * - Solo prezzi letti sulla pagina ufficiale dell'operatore, con link e
 *   data di controllo. Mai stime, medie o prezzi riportati da terzi.
 * - Solo operatori con un prezzo nazionale per fascia di potenza. Chi ha
 *   prezzi diversi per stazione o variabili con l'affluenza (Atlante,
 *   Ionity, Electra, A2A, Tesla) resta fuori: per loro vale il prezzo PUN,
 *   se c'è, o quello indicato dall'utente.
 * - Il prezzo PUN del singolo punto, quando esiste, vale più del listino.
 * - Ricontrollare le pagine almeno una volta al mese e aggiornare
 *   `checkedOn`; l'osservatorio mensile Adiconsum sulle tariffe aiuta a
 *   notare i cambi.
 *
 * L'operatore si riconosce dal codice del punto (EVSE ID, formato eMI3):
 * paese + sigla operatore, es. `IT*ENX*E123*1` → `ITENX`.
 */

export interface PowerBand {
  id: string
  /** Estremi della fascia per il filtro potenza della PUN, kW inclusi. */
  minKw: number
  maxKw: number
  /**
   * Potenza nominale massima della fascia, da confrontare con i limiti dei
   * listini. I punti "da 22 kW" arrivano anche come 22,08 o 22,17 kW: la
   * prima fascia arriva a 23 kW ma vale come "fino a 22 kW".
   */
  nominalMaxKw: number
}

/** Fasce di potenza del punto, costruite sui limiti dei listini. */
export const POWER_BANDS: readonly PowerBand[] = [
  { id: 'upTo22', minKw: 0, maxKw: 23, nominalMaxKw: 22 },
  { id: 'upTo43', minKw: 23.001, maxKw: 43.5, nominalMaxKw: 43 },
  { id: 'below75', minKw: 43.501, maxKw: 74.999, nominalMaxKw: 74 },
  { id: 'below100', minKw: 75, maxKw: 99.999, nominalMaxKw: 99 },
  { id: 'below150', minKw: 100, maxKw: 149.999, nominalMaxKw: 149 },
  { id: 'from150', minKw: 150, maxKw: 450, nominalMaxKw: 450 },
]

export interface OperatorTariffTier {
  /** Potenza massima del punto (inclusa) per questa fascia; null = oltre. */
  maxKw: number | null
  pricePerKWh: number
  /** Prezzo nella fascia notturna, se l'operatore ne ha una. */
  nightPricePerKWh?: number
}

export interface OperatorTariff {
  id: string
  /** Nome mostrato in pagina. */
  name: string
  /** Sigle operatore (paese + 3 caratteri) dei codici dei punti. */
  partyIds: string[]
  /** Come si chiama la tariffa presso l'operatore. */
  productName: string
  sourceUrl: string
  /** Data dell'ultimo controllo della pagina ufficiale (AAAA-MM-GG). */
  checkedOn: string
  /** Fascia notturna, ore intere ora italiana: da `fromHour` a `toHour` esclusa. */
  night?: { fromHour: number; toHour: number }
  /** Fasce in ordine di potenza crescente. */
  tiers: OperatorTariffTier[]
  /** Avvertenza dell'operatore da mostrare accanto al prezzo. */
  note?: string
}

export const OPERATOR_TARIFFS: readonly OperatorTariff[] = [
  {
    id: 'enel-x-way',
    name: 'Enel X Way',
    partyIds: ['ITENX'],
    productName: 'Pay Per Use Basic (app Enel On Your Way)',
    sourceUrl: 'https://www.enel.it/it-it/mobilita-elettrica/tariffe-abbonamenti',
    checkedOn: '2026-12-03',
    // Giorno 7:00-19:59, notte 20:00-6:59.
    night: { fromHour: 20, toHour: 7 },
    tiers: [
      // Ricarica quick, AC fino a 43 kW.
      { maxKw: 43, pricePerKWh: 0.73, nightPricePerKWh: 0.57 },
      // Ricarica fast, DC 43-99 kW.
      { maxKw: 99, pricePerKWh: 0.79, nightPricePerKWh: 0.63 },
      // Ricarica ultra fast, HPC oltre 99 kW: stesso prezzo giorno e notte.
      { maxKw: null, pricePerKWh: 0.82 },
    ],
  },
  {
    id: 'plenitude',
    name: 'Plenitude On The Road (Be Charge)',
    partyIds: ['ITPLN', 'ITBEC'],
    productName: 'Pay Per Use',
    sourceUrl: 'https://eniplenitude.com/mobilita-elettrica/tariffe-ricarica-auto-elettrica',
    checkedOn: '2026-12-03',
    tiers: [
      // Quick, AC fino a 22 kW.
      { maxKw: 22, pricePerKWh: 0.65 },
      // Fast, DC fino a 75 kW.
      { maxKw: 74, pricePerKWh: 0.85 },
      // Fast+ e Ultra Fast, DC da 75 kW.
      { maxKw: null, pricePerKWh: 0.9 },
    ],
    note: "In alcune stazioni il prezzo può cambiare per accordi con il gestore del sito: l'app dell'operatore mostra quello applicato.",
  },
]

const tariffsByParty = new Map(
  OPERATOR_TARIFFS.flatMap((tariff) => tariff.partyIds.map((partyId) => [partyId, tariff] as const)),
)
const tariffsById = new Map(OPERATOR_TARIFFS.map((tariff) => [tariff.id, tariff]))

/** Paese + sigla operatore dal codice del punto, con o senza asterischi. */
export function getEvsePartyId(evseId: string): string | null {
  const compact = evseId.replace(/\*/g, '').toUpperCase()
  return /^[A-Z]{2}[A-Z0-9]{3}/.test(compact) ? compact.slice(0, 5) : null
}

export function getOperatorTariffForEvse(evseId: string): OperatorTariff | null {
  const partyId = getEvsePartyId(evseId)
  return partyId ? (tariffsByParty.get(partyId) ?? null) : null
}

export function getOperatorTariffById(id: string): OperatorTariff | null {
  return tariffsById.get(id) ?? null
}

function getRomeHour(now: Date): number {
  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Rome',
    hour: 'numeric',
    hourCycle: 'h23',
  }).format(now)
  return Number(hour)
}

function isNight(tariff: OperatorTariff, now: Date): boolean {
  if (!tariff.night) return false

  const hour = getRomeHour(now)
  const { fromHour, toHour } = tariff.night
  return fromHour > toHour ? hour >= fromHour || hour < toHour : hour >= fromHour && hour < toHour
}

export interface ListPrice {
  pricePerKWh: number
  tariffId: string
}

/** Prezzo di listino di un punto in questo momento, se l'operatore ne ha uno. */
export function getListPrice(evseId: string, band: PowerBand | undefined, now: Date): ListPrice | null {
  if (!band) return null

  const tariff = getOperatorTariffForEvse(evseId)
  if (!tariff) return null

  const tier = tariff.tiers.find((candidate) => candidate.maxKw === null || band.nominalMaxKw <= candidate.maxKw)
  if (!tier) return null

  const pricePerKWh = isNight(tariff, now) && tier.nightPricePerKWh !== undefined
    ? tier.nightPricePerKWh
    : tier.pricePerKWh

  return { pricePerKWh, tariffId: tariff.id }
}

/** Prezzi di listino dei punti di cui si conosce la fascia di potenza. */
export function getListPrices(
  evseIds: Iterable<string>,
  powerBands: ReadonlyMap<string, PowerBand>,
  now: Date,
): Map<string, ListPrice> {
  const prices = new Map<string, ListPrice>()

  for (const evseId of evseIds) {
    const price = getListPrice(evseId, powerBands.get(evseId), now)
    if (price) prices.set(evseId, price)
  }

  return prices
}
