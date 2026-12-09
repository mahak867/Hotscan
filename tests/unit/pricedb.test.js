import { describe, it, expect } from 'vitest'
import DB, { dbLookup } from '../../src/pricedb.js'

describe('dbLookup', () => {
  it('returns null for empty input', () => {
    expect(dbLookup('')).toBeNull()
    expect(dbLookup(null)).toBeNull()
  })
  it('matches exact and case-insensitive keys', () => {
    expect(dbLookup('Ford GT40')._dbKey).toBe('Ford GT40')
    expect(dbLookup('  kitt ')._dbKey).toBe('KITT')
  })
  it('resolves aliases', () => {
    expect(dbLookup('Hot Wheels Ecto 1 2023')._dbKey).toBe('Ghostbusters Ecto-1')
    expect(dbLookup('pagani zonda')._dbKey).toBe('Pagani Huayra')
  })
  it('refuses short or generic queries instead of guessing', () => {
    expect(dbLookup('GT')).toBeNull()
    expect(dbLookup('Truck')).toBeNull()
    expect(dbLookup('Zzzzzz unknown casting')).toBeNull()
  })
  it('formats rows with provenance and derived copy', () => {
    const r = dbLookup('Custom Camaro')
    expect(r).toMatchObject({ india_retail_inr: '₹3000-6000', price_trend: 'Rising', demand: 'high', _dbHit: true })
    expect(r.data_quality).toMatch(/not live/)
    expect(r.price_trend_reason).toBe('Growing collector demand in India')
  })
  it('every row has six fields with a known trend and demand', () => {
    for (const [k, row] of Object.entries(DB)) {
      expect(row, k).toHaveLength(6)
      expect(['Rising', 'Stable', 'Falling'], k).toContain(row[4])
      expect(['high', 'medium', 'low'], k).toContain(row[5])
    }
  })
})
