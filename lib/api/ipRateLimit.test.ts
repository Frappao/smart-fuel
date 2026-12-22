import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createIpRateLimit } from './ipRateLimit'

function requestFrom(headers: Record<string, string>): Request {
  return new Request('http://localhost/api/test', { headers })
}

describe('createIpRateLimit', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('blocks an IP over the limit until its window ends', () => {
    const { check } = createIpRateLimit({ limit: 2, windowMs: 60_000 })
    const request = requestFrom({ 'x-real-ip': '192.0.2.1' })

    expect(check(request)).toBeNull()
    expect(check(request)).toBeNull()
    vi.advanceTimersByTime(20_000)
    expect(check(request)).toBe(40)
    vi.advanceTimersByTime(40_000)
    expect(check(request)).toBeNull()
  })

  it('counts each IP separately, also from x-forwarded-for', () => {
    const { check } = createIpRateLimit({ limit: 1, windowMs: 60_000 })

    expect(check(requestFrom({ 'x-forwarded-for': '192.0.2.1, 198.51.100.1' }))).toBeNull()
    expect(check(requestFrom({ 'x-forwarded-for': '192.0.2.2' }))).toBeNull()
    expect(check(requestFrom({ 'x-forwarded-for': '192.0.2.1' }))).toBe(60)
  })

  it('does not limit requests without an IP', () => {
    const { check } = createIpRateLimit({ limit: 1, windowMs: 60_000 })

    expect(check(requestFrom({}))).toBeNull()
    expect(check(requestFrom({}))).toBeNull()
  })
})
