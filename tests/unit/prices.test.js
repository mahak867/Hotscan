import { describe, it, expect } from 'vitest'
import { getDemand, isAllowedOrigin } from '../../api/prices.js'
// Range parsing and clamping moved to shared/pricing.js, used by both the app and
// this endpoint; tests/unit/pricing.test.js covers clamping (reconcile).
import { parseRange } from '../../shared/pricing.js'

describe('parseRange', () => {
  it('parses ranges, single values and rupee/commas', () => {
    expect(parseRange('200-350')).toEqual([200, 350])
    expect(parseRange('₹1,200')).toEqual([1200, 1200])
    expect(parseRange('350 - 200')).toEqual([200, 350])
    expect(parseRange('1.49')).toEqual([1.49, 1.49])
    expect(parseRange('')).toBeNull()
    expect(parseRange('ask seller')).toBeNull()
  })
})

describe('getDemand', () => {
  it('flags known high-demand castings', () => {
    // Demand is about the casting; the rarity tier already sets the price band.
    expect(getDemand('Super Treasure Hunt Nissan Skyline')).toBe('high')
    expect(getDemand('Fast Furious Supra')).toBe('high')
    expect(getDemand('Super Treasure Hunt Rod Squad')).toBe('medium')
    expect(getDemand('Basic Sedan')).toBe('medium')
    expect(getDemand(undefined)).toBe('medium')
  })
})

describe('isAllowedOrigin', () => {
  it('allows production and Vercel preview origins only', () => {
    expect(isAllowedOrigin('https://hotscan.in')).toBe(true)
    expect(isAllowedOrigin('https://hotscan-git-x.vercel.app')).toBe(true)
    expect(isAllowedOrigin('https://evil.example.com')).toBe(false)
    expect(isAllowedOrigin('https://hotscan.in.evil.com')).toBe(false)
    expect(isAllowedOrigin('')).toBe(false)
  })
})
