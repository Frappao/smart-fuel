import 'server-only'

/** Oltre questo numero di IP in memoria si scartano i più vecchi. */
const MAX_TRACKED_IPS = 10_000

function getClientIp(request: Request): string | null {
  // Vercel riscrive entrambi gli header: il client non può falsificarli.
  return (
    request.headers.get('x-real-ip')?.trim() ||
    request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    null
  )
}

/**
 * Limite di richieste per IP a finestra fissa, nella memoria dell'istanza.
 *
 * Affianca la regola del firewall Vercel (il piano Hobby ne ammette una sola).
 * Ogni istanza conta per sé e riparte da zero dopo un riavvio: è un freno
 * agli abusi, non un tetto esatto.
 *
 * `check` conta la richiesta e restituisce i secondi da aspettare se il limite
 * è superato, altrimenti null. Senza IP (test, script) non limita.
 */
export function createIpRateLimit({ limit, windowMs }: { limit: number; windowMs: number }) {
  const windows = new Map<string, { count: number; resetsAt: number }>()

  function check(request: Request): number | null {
    const ip = getClientIp(request)
    if (ip === null) return null

    const now = Date.now()
    const current = windows.get(ip)

    if (current && current.resetsAt > now) {
      if (current.count >= limit) return Math.ceil((current.resetsAt - now) / 1_000)
      current.count += 1
      return null
    }

    // Reinserire in coda tiene la Map in ordine di scadenza.
    windows.delete(ip)
    for (const [trackedIp, entry] of windows) {
      if (entry.resetsAt > now && windows.size < MAX_TRACKED_IPS) break
      windows.delete(trackedIp)
    }
    windows.set(ip, { count: 1, resetsAt: now + windowMs })
    return null
  }

  return { check }
}
