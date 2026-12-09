import { describe, it, expect } from 'vitest'
import { parseRange, sanityClamp, getDemand, isAllowedOrigin } from '../../api/prices.js'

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

describe('sanityClamp', () => {
  it('keeps a plausible AI price inside the band multiples', () => {
    expect(sanityClamp('400-900', '200-350', 1, 5)).toBe('400-900')
  })
  it('caps hallucinated highs at band ceiling * maxMult', () => {
    expect(sanityClamp('500-99999', '200-350', 1, 5)).toBe('500-1750')
  })
  it('lifts near-zero lows to 30% of the floor', () => {
    expect(sanityClamp('1-300', '200-350', 1, 5)).toBe('60-300')
  })
  it('collapses to a single value when low == high', () => {
    expect(sanityClamp('100000', '200-350', 1, 2)).toBe('700')
  })
  it('falls back sensibly when parsing fails', () => {
    expect(sanityClamp('unknown', '200-350', 1, 5)).toBe('200-350')
    expect(sanityClamp('400-900', '', 1, 5)).toBe('400-900')
  })
})

describe('getDemand', () => {
  it('flags known high-demand lines', () => {
    expect(getDemand('Super Treasure Hunt Nissan')).toBe('high')
    expect(getDemand('Fast Furious Supra')).toBe('high')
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
