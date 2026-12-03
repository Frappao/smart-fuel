import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'

import { buildMunicipalityCatalog, type CatalogStationRow } from '../lib/cities/municipalityCatalog'
import { POPULAR_CITIES } from '../lib/cities/popularCities'
import { createSupabaseServerClient } from '../lib/supabase/server'

// Rigenera lib/cities/municipalities.generated.json, l'elenco dei comuni con
// almeno un distributore con prezzi (pagine /prezzi-carburanti/[citta]).
// Solo lettura sul database configurato in .env.local.
// Uso: npm run cities:generate (rilanciarlo quando MIMIT aggiunge comuni).

const PAGE_SIZE = 1000

describe.skipIf(process.env.RUN_GENERATE_MUNICIPALITIES !== '1')('generate municipalities catalog', () => {
  test(
    'reads stations with prices and writes the catalog',
    async () => {
      const envFile = join(process.cwd(), '.env.local')
      if (existsSync(envFile)) process.loadEnvFile(envFile)

      const supabase = createSupabaseServerClient()
      const rows: CatalogStationRow[] = []

      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await supabase
          .from('stations')
          .select('id, city, province, latitude, longitude, fuel_prices!inner(station_id)')
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1)

        if (error) throw new Error(`Lettura impianti fallita: ${error.message}`)
        const page = (data ?? []) as Array<CatalogStationRow & { id: number }>
        rows.push(
          ...page.map(({ city, province, latitude, longitude }) => ({ city, province, latitude, longitude })),
        )
        if (page.length < PAGE_SIZE) break
      }

      const { municipalities, aliases, unmatchedPopular } = buildMunicipalityCatalog(rows, POPULAR_CITIES)

      expect(unmatchedPopular).toEqual([])
      expect(municipalities.length).toBeGreaterThan(1000)

      const output = join(process.cwd(), 'lib/cities/municipalities.generated.json')
      // Un comune per riga: diff leggibili quando si rigenera.
      const lines = [
        '{',
        `  "generatedAt": ${JSON.stringify(new Date().toISOString())},`,
        `  "aliases": ${JSON.stringify(aliases)},`,
        '  "municipalities": [',
        municipalities.map((m) => `    ${JSON.stringify(m)}`).join(',\n'),
        '  ]',
        '}',
      ]
      await writeFile(output, `${lines.join('\n')}\n`)

      console.info(
        `[cities] ${rows.length} impianti con prezzi → ${municipalities.length} comuni, ${Object.keys(aliases).length} alias`,
      )
    },
    120_000,
  )
})
