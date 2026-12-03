// Province italiane con la sigla usata nei dati MIMIT (colonna stations.province).
// Elenco statico: le 107 sigle presenti nell'anagrafica impianti (2026-12).

export interface ItalianProvince {
  code: string
  name: string
  slug: string
  region: string
  regionSlug: string
}

export interface ItalianRegion {
  name: string
  slug: string
}

/** Slug URL di un nome di luogo: minuscolo, senza accenti, apostrofi e spazi come trattino. */
export function slugifyPlace(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const RAW_PROVINCES: Array<[code: string, name: string, region: string]> = [
  ['TO', 'Torino', 'Piemonte'],
  ['VC', 'Vercelli', 'Piemonte'],
  ['NO', 'Novara', 'Piemonte'],
  ['CN', 'Cuneo', 'Piemonte'],
  ['AT', 'Asti', 'Piemonte'],
  ['AL', 'Alessandria', 'Piemonte'],
  ['BI', 'Biella', 'Piemonte'],
  ['VB', 'Verbano-Cusio-Ossola', 'Piemonte'],
  ['AO', 'Aosta', "Valle d'Aosta"],
  ['VA', 'Varese', 'Lombardia'],
  ['CO', 'Como', 'Lombardia'],
  ['SO', 'Sondrio', 'Lombardia'],
  ['MI', 'Milano', 'Lombardia'],
  ['BG', 'Bergamo', 'Lombardia'],
  ['BS', 'Brescia', 'Lombardia'],
  ['PV', 'Pavia', 'Lombardia'],
  ['CR', 'Cremona', 'Lombardia'],
  ['MN', 'Mantova', 'Lombardia'],
  ['LC', 'Lecco', 'Lombardia'],
  ['LO', 'Lodi', 'Lombardia'],
  ['MB', 'Monza e della Brianza', 'Lombardia'],
  ['BZ', 'Bolzano', 'Trentino-Alto Adige'],
  ['TN', 'Trento', 'Trentino-Alto Adige'],
  ['VR', 'Verona', 'Veneto'],
  ['VI', 'Vicenza', 'Veneto'],
  ['BL', 'Belluno', 'Veneto'],
  ['TV', 'Treviso', 'Veneto'],
  ['VE', 'Venezia', 'Veneto'],
  ['PD', 'Padova', 'Veneto'],
  ['RO', 'Rovigo', 'Veneto'],
  ['UD', 'Udine', 'Friuli-Venezia Giulia'],
  ['GO', 'Gorizia', 'Friuli-Venezia Giulia'],
  ['TS', 'Trieste', 'Friuli-Venezia Giulia'],
  ['PN', 'Pordenone', 'Friuli-Venezia Giulia'],
  ['IM', 'Imperia', 'Liguria'],
  ['SV', 'Savona', 'Liguria'],
  ['GE', 'Genova', 'Liguria'],
  ['SP', 'La Spezia', 'Liguria'],
  ['PC', 'Piacenza', 'Emilia-Romagna'],
  ['PR', 'Parma', 'Emilia-Romagna'],
  ['RE', 'Reggio Emilia', 'Emilia-Romagna'],
  ['MO', 'Modena', 'Emilia-Romagna'],
  ['BO', 'Bologna', 'Emilia-Romagna'],
  ['FE', 'Ferrara', 'Emilia-Romagna'],
  ['RA', 'Ravenna', 'Emilia-Romagna'],
  ['FC', 'Forlì-Cesena', 'Emilia-Romagna'],
  ['RN', 'Rimini', 'Emilia-Romagna'],
  ['MS', 'Massa-Carrara', 'Toscana'],
  ['LU', 'Lucca', 'Toscana'],
  ['PT', 'Pistoia', 'Toscana'],
  ['FI', 'Firenze', 'Toscana'],
  ['LI', 'Livorno', 'Toscana'],
  ['PI', 'Pisa', 'Toscana'],
  ['AR', 'Arezzo', 'Toscana'],
  ['SI', 'Siena', 'Toscana'],
  ['GR', 'Grosseto', 'Toscana'],
  ['PO', 'Prato', 'Toscana'],
  ['PG', 'Perugia', 'Umbria'],
  ['TR', 'Terni', 'Umbria'],
  ['PU', 'Pesaro e Urbino', 'Marche'],
  ['AN', 'Ancona', 'Marche'],
  ['MC', 'Macerata', 'Marche'],
  ['AP', 'Ascoli Piceno', 'Marche'],
  ['FM', 'Fermo', 'Marche'],
  ['VT', 'Viterbo', 'Lazio'],
  ['RI', 'Rieti', 'Lazio'],
  ['RM', 'Roma', 'Lazio'],
  ['LT', 'Latina', 'Lazio'],
  ['FR', 'Frosinone', 'Lazio'],
  ['AQ', "L'Aquila", 'Abruzzo'],
  ['TE', 'Teramo', 'Abruzzo'],
  ['PE', 'Pescara', 'Abruzzo'],
  ['CH', 'Chieti', 'Abruzzo'],
  ['CB', 'Campobasso', 'Molise'],
  ['IS', 'Isernia', 'Molise'],
  ['CE', 'Caserta', 'Campania'],
  ['BN', 'Benevento', 'Campania'],
  ['NA', 'Napoli', 'Campania'],
  ['AV', 'Avellino', 'Campania'],
  ['SA', 'Salerno', 'Campania'],
  ['FG', 'Foggia', 'Puglia'],
  ['BA', 'Bari', 'Puglia'],
  ['TA', 'Taranto', 'Puglia'],
  ['BR', 'Brindisi', 'Puglia'],
  ['LE', 'Lecce', 'Puglia'],
  ['BT', 'Barletta-Andria-Trani', 'Puglia'],
  ['PZ', 'Potenza', 'Basilicata'],
  ['MT', 'Matera', 'Basilicata'],
  ['CS', 'Cosenza', 'Calabria'],
  ['CZ', 'Catanzaro', 'Calabria'],
  ['RC', 'Reggio Calabria', 'Calabria'],
  ['KR', 'Crotone', 'Calabria'],
  ['VV', 'Vibo Valentia', 'Calabria'],
  ['TP', 'Trapani', 'Sicilia'],
  ['PA', 'Palermo', 'Sicilia'],
  ['ME', 'Messina', 'Sicilia'],
  ['AG', 'Agrigento', 'Sicilia'],
  ['CL', 'Caltanissetta', 'Sicilia'],
  ['EN', 'Enna', 'Sicilia'],
  ['CT', 'Catania', 'Sicilia'],
  ['RG', 'Ragusa', 'Sicilia'],
  ['SR', 'Siracusa', 'Sicilia'],
  ['SS', 'Sassari', 'Sardegna'],
  ['NU', 'Nuoro', 'Sardegna'],
  ['CA', 'Cagliari', 'Sardegna'],
  ['OR', 'Oristano', 'Sardegna'],
  ['SU', 'Sud Sardegna', 'Sardegna'],
]

export const ITALIAN_PROVINCES: ItalianProvince[] = RAW_PROVINCES.map(([code, name, region]) => ({
  code,
  name,
  slug: slugifyPlace(name),
  region,
  regionSlug: slugifyPlace(region),
}))

export const ITALIAN_REGIONS: ItalianRegion[] = Array.from(
  new Map(ITALIAN_PROVINCES.map((p) => [p.regionSlug, { name: p.region, slug: p.regionSlug }])).values(),
).sort((a, b) => a.name.localeCompare(b.name, 'it'))

const provincesByCode = new Map(ITALIAN_PROVINCES.map((p) => [p.code, p]))
const provincesBySlug = new Map(ITALIAN_PROVINCES.map((p) => [p.slug, p]))
const regionsBySlug = new Map(ITALIAN_REGIONS.map((r) => [r.slug, r]))

export function getProvinceByCode(code: string | null | undefined): ItalianProvince | undefined {
  if (!code) return undefined
  return provincesByCode.get(code.trim().toUpperCase())
}

export function getProvinceBySlug(slug: string): ItalianProvince | undefined {
  return provincesBySlug.get(slug)
}

export function getRegionBySlug(slug: string): ItalianRegion | undefined {
  return regionsBySlug.get(slug)
}

export function getProvincesByRegion(regionSlug: string): ItalianProvince[] {
  return ITALIAN_PROVINCES.filter((p) => p.regionSlug === regionSlug).sort((a, b) =>
    a.name.localeCompare(b.name, 'it'),
  )
}
