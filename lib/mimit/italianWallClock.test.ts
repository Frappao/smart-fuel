import { describe, expect, it } from 'vitest'

import { shiftWallClock, storedCommunicatedAtToWallClock, toItalianWallClock } from './italianWallClock'

describe('toItalianWallClock', () => {
  it('uses CET in winter and CEST in summer', () => {
    expect(toItalianWallClock(new Date('2026-12-03T08:47:19Z'))).toBe('2026-12-03T09:47:19')
    expect(toItalianWallClock(new Date('2026-07-10T08:47:19Z'))).toBe('2026-07-10T10:47:19')
  })

  it('keeps the wall clock of an API date with offset', () => {
    expect(toItalianWallClock(new Date('2026-12-03T09:47:19+01:00'))).toBe('2026-12-03T09:47:19')
  })

  it('crosses midnight', () => {
    expect(toItalianWallClock(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01T00:30:00')
  })
})

describe('storedCommunicatedAtToWallClock', () => {
  it('drops the UTC offset of the stored value', () => {
    expect(storedCommunicatedAtToWallClock('2026-12-02T08:04:44+00:00')).toBe('2026-12-02T08:04:44')
    expect(storedCommunicatedAtToWallClock('2026-12-02 08:04:44+00')).toBe('2026-12-02T08:04:44')
  })

  it('returns null for invalid dates', () => {
    expect(storedCommunicatedAtToWallClock('non è una data')).toBeNull()
  })
})

describe('shiftWallClock', () => {
  it('moves the time by minutes, across days', () => {
    expect(shiftWallClock('2026-12-03T00:30:00', -60)).toBe('2026-12-02T23:30:00')
    expect(shiftWallClock('2026-12-03T09:00:00', 15)).toBe('2026-12-03T09:15:00')
  })
})
