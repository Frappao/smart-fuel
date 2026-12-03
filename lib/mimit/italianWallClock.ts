const ROME_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Rome',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

/**
 * Ora italiana di un istante, nel formato di communicated_at:
 * `YYYY-MM-DDTHH:mm:ss` senza fuso (vedi parseMimitDateTime). Le stringhe in
 * questo formato si confrontano come testo.
 */
export function toItalianWallClock(date: Date): string {
  const parts: Record<string, string> = {}

  for (const part of ROME_FORMATTER.formatToParts(date)) {
    parts[part.type] = part.value
  }

  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`
}

/**
 * communicated_at letto dal database (es. `2026-12-02T08:04:44+00:00`):
 * l'ora UTC salvata è l'ora italiana, quindi basta togliere il fuso.
 */
export function storedCommunicatedAtToWallClock(value: string): string | null {
  const time = Date.parse(value)

  return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 19) : null
}

/** Sposta un orario `YYYY-MM-DDTHH:mm:ss` di `minutes` minuti. */
export function shiftWallClock(wallClock: string, minutes: number): string {
  const time = Date.parse(`${wallClock}Z`)

  return new Date(time + minutes * 60_000).toISOString().slice(0, 19)
}
