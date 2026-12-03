import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, test } from 'vitest'

import { importMimitLivePrices } from '../lib/mimit/live/importMimitLivePrices'
import { recordImportRun } from '../lib/mimit/recordImportRun'

// Prezzi live dall'API del MIMIT (docs/prezzi-live.md), eseguiti dal Mac:
// l'API risponde alle reti italiane ma non ai datacenter AWS (Supabase,
// Vercel). Lanciato da launchd ogni 10 minuti
// (scripts/install-mimit-launchd.sh --live). Salva solo i prezzi comunicati
// dopo l'ultimo presente nel database; l'import giornaliero del CSV resta la
// base. MIMIT_LIVE_DRY_RUN=1 legge API e database senza scrivere niente
// (per provare un host nuovo). Usa Vitest come runner perché i moduli importano 'server-only'.
// Scrive sul database configurato in .env.local.

describe.skipIf(process.env.RUN_LIVE_MIMIT_IMPORT !== '1')('live MIMIT import', () => {
  test(
    'imports live MIMIT prices and records the run',
    async () => {
      // @next/env in modalità test ignora .env.local: lo carichiamo
      // direttamente (le variabili già presenti non vengono sovrascritte).
      const envFile = join(process.cwd(), '.env.local')

      if (existsSync(envFile)) {
        process.loadEnvFile(envFile)
      }

      const startedAt = new Date()
      const dryRun = process.env.MIMIT_LIVE_DRY_RUN === '1'

      try {
        const result = await importMimitLivePrices(startedAt, { dryRun })
        const finishedAt = new Date()
        const failed = result.failedRegions.map((r) => `${r.region} (${r.error})`).join('; ')

        console.info(
          `[mimit-live]${dryRun ? ' PROVA A VUOTO, niente salvato:' : ''} ${finishedAt.getTime() - startedAt.getTime()} ms: ${result.liveStations} impianti letti, ` +
            `${result.changedStations} con comunicazioni dopo ${result.since ?? 'inizio'}, ` +
            `${result.pricesWritten - result.pricesKeptNewer} prezzi aggiornati, ` +
            `${result.pricesSkipped} senza anagrafica` +
            (failed ? `, regioni fallite: ${failed}` : ''),
        )

        if (dryRun) return

        await recordImportRun({
          source: 'mimit-live',
          startedAt,
          finishedAt,
          status: 'success',
          stationsImported: result.changedStations,
          fuelPricesImported: result.pricesWritten - result.pricesKeptNewer,
          fuelPricesSkipped: result.pricesSkipped,
          errorMessage: failed ? `Regioni fallite: ${failed}` : null,
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        console.error('[mimit-live] import fallito:', message)

        // Senza rete (Mac appena sveglio) non sporchiamo lo storico; un rifiuto
        // del MIMIT (connessione chiusa, HTTP 403) invece va registrato.
        if (/ENOTFOUND|EAI_AGAIN|ENETUNREACH|ENETDOWN/.test(message)) {
          return
        }

        if (dryRun) throw error

        await recordImportRun({
          source: 'mimit-live',
          startedAt,
          finishedAt: new Date(),
          status: 'error',
          errorMessage: message,
        })

        throw error
      }
    },
    120_000,
  )
})
