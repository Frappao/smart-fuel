interface Positioned {
  latitude: number
  longitude: number
  distanceMeters: number
}

const METERS_PER_DEGREE_LATITUDE = 111_320

/**
 * Sceglie al massimo `limit` impianti distribuiti su tutta l'area invece dei
 * più vicini al centro: divide il quadrato che contiene il cerchio in una
 * griglia e prende a turno un impianto per cella (prima i più vicini al
 * centro di ricerca). Serve alla mappa prezzi: nelle città dense i più vicini
 * starebbero tutti in un chilometro e il resto della mappa resterebbe vuoto.
 * Non dice niente sulla convenienza: per il calcolo vedi
 * selectCandidatesByNetFuel.
 *
 * `stations` deve essere ordinato per distanza dal centro (come lo restituisce
 * nearby_stations); il risultato mantiene quell'ordine.
 */
export function spreadStations<T extends Positioned>(
  stations: T[],
  center: { latitude: number; longitude: number },
  radiusMeters: number,
  limit: number,
): T[] {
  if (stations.length <= limit) return stations

  const cellsPerSide = Math.max(1, Math.ceil(Math.sqrt(limit)))
  const latitudeSpan = (radiusMeters * 2) / METERS_PER_DEGREE_LATITUDE
  const cosLatitude = Math.max(0.01, Math.cos((center.latitude * Math.PI) / 180))
  const longitudeSpan = latitudeSpan / cosLatitude
  const minLatitude = center.latitude - latitudeSpan / 2
  const minLongitude = center.longitude - longitudeSpan / 2
  const clampCell = (value: number) => Math.min(cellsPerSide - 1, Math.max(0, Math.floor(value)))

  // Le celle nascono nell'ordine del loro impianto più vicino al centro.
  const cells = new Map<number, number[]>()
  stations.forEach((station, index) => {
    const row = clampCell(((station.latitude - minLatitude) / latitudeSpan) * cellsPerSide)
    const column = clampCell(((station.longitude - minLongitude) / longitudeSpan) * cellsPerSide)
    const key = row * cellsPerSide + column
    const cell = cells.get(key)
    if (cell) cell.push(index)
    else cells.set(key, [index])
  })

  const picked: number[] = []
  const queues = [...cells.values()]

  for (let round = 0; picked.length < limit; round += 1) {
    let added = false
    for (const queue of queues) {
      if (round < queue.length) {
        picked.push(queue[round])
        added = true
        if (picked.length === limit) break
      }
    }
    if (!added) break
  }

  return picked.sort((a, b) => a - b).map((index) => stations[index])
}
