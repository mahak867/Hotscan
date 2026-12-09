import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanINR, parseINR, escHtml, sanitize, rcls, isProActive } from '../../src/utils.js'

describe('INR helpers', () => {
  it('cleanINR strips leading rupee signs only', () => {
    expect(cleanINR('₹₹8000-25000')).toBe('8000-25000')
    expect(cleanINR('8000₹')).toBe('8000₹')
    expect(cleanINR('')).toBe('')
    expect(cleanINR(null)).toBe('')
  })
  it('parseINR takes the lower bound and ignores commas', () => {
    expect(parseINR('₹1,200-3,500')).toBe(1200)
    expect(parseINR('450')).toBe(450)
    expect(parseINR('n/a', 99)).toBe(99)
    expect(parseINR(undefined, 250)).toBe(250)
    expect(parseINR('garbage')).toBe(0)
  })
})

describe('escaping', () => {
  it('escHtml escapes all HTML-significant characters', () => {
    expect(escHtml(`<img src=x onerror="a('b')">&`)).toBe('&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;')
    expect(escHtml(null)).toBe('')
    expect(escHtml(0)).toBe('0')
  })
  it('sanitize escapes, trims and caps length at 500', () => {
    expect(sanitize('  <b>"hi"</b>  ')).toBe('&lt;b&gt;&quot;hi&quot;&lt;/b&gt;')
    expect(sanitize('x'.repeat(600))).toHaveLength(500)
    expect(sanitize(undefined)).toBe('')
  })
})

describe('rcls rarity class', () => {
  it.each([
    ['Super Treasure Hunt', 'rs'], ['Treasure Hunt', 'rt'], ['Error Car', 're'],
    ['Rare', 'rr'], ['Vintage', 'rr'], ['Premium', 'rr'], ['Uncommon', 'ru'], ['Common', 'rc'], [undefined, 'rc'],
  ])('%s -> %s', (r, cls) => expect(rcls(r)).toBe(cls))
})

describe('isProActive', () => {
  afterEach(() => vi.useRealTimers())
  it('requires is_pro and an unexpired pro_until', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-06-01T00:00:00Z'))
    expect(isProActive(null)).toBe(false)
    expect(isProActive({ is_pro: true })).toBe(false) // lifetime Pro no longer granted
    expect(isProActive({ is_pro: true, pro_until: '2026-06-30T00:00:00Z' })).toBe(true)
    expect(isProActive({ is_pro: true, pro_until: '2026-05-01T00:00:00Z' })).toBe(false)
    expect(isProActive({ is_pro: true, pro_until: 'not a date' })).toBe(false)
    expect(isProActive({ is_pro: false, pro_until: '2027-01-01T00:00:00Z' })).toBe(false)
    expect(isProActive({ is_developer: true })).toBe(true)
  })
})
