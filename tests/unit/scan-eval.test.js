import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { parseWikiTables } from '../../scripts/lib/wiki-table.mjs'
import { labelRows, finalise, sizedImageUrl } from '../../scripts/lib/eval-labels.mjs'
import { nameMatches, seriesMatches, scoreOne, summarise, markdownReport, sampleEvenly } from '../../scripts/lib/eval-score.mjs'
import { bandFor } from '../../src/scan/classify.js'

const html = readFileSync(new URL('./fixtures/wiki-versions.html', import.meta.url), 'utf8')
const tables = parseWikiTables(html, JSDOM)
const band = (r) => bandFor(r).r

describe('wiki table parser', () => {
  it('reads every table with a Photo column, with its section heading', () => {
    expect(tables).toHaveLength(2)
    expect(tables[0].heading).toBe('Versions')
    expect(tables[1].heading).toBe('2023 Super Treasure Hunts')
    expect(tables[0].headers[0]).toBe('Col #')
  })

  it('carries a rowspan cell down to the next row', () => {
    const sth = tables[0].rows[2]
    expect(sth[0].text).toBe('246/250')
    expect(sth[3].text).toBe('Spectraflame Purple')
  })

  it('takes the full-size image link, not the lazy thumbnail', () => {
    expect(tables[0].rows[0][9].image).toMatch(/DSC_5611\.jpg\/revision\/latest\?cb=/)
    expect(tables[0].rows[6][9].image).toBeNull()
  })
})

describe('labelling rules', () => {
  const casting = labelRows({ page: 'Porsche', kind: 'casting', name: 'Porsche 911 GT3 RS', castingYear: '2016' }, [tables[0]])

  it('labels numbered mainline, STH, premium and multipack rows from the wiki text', () => {
    expect(casting.map((i) => [i.release_year, i.rarity])).toEqual([
      [2016, 'Common'],
      [2019, 'Common'],
      [2019, 'Super Treasure Hunt'],
      [2021, 'Premium'],
      [2022, 'Common']
    ])
  })

  it('skips employee exclusives and rows without a photo', () => {
    expect(casting.find((i) => /Employee/.test(i.image_url))).toBeUndefined()
    expect(casting.find((i) => i.release_year === 2027)).toBeUndefined()
  })

  it('fills line, India band and series without the collection number', () => {
    const p = casting.find((i) => i.rarity === 'Premium')
    expect(p.line).toBe('premium')
    expect(p.price_band_inr).toBe('800-1500')
    expect(casting[0].series).toBe('HW Exotics')
    expect(casting[0].casting_year).toBe('2016')
  })

  it('reads the rarity of a Treasure Hunt page from its section heading', () => {
    const hunts = labelRows({ page: '2023_TH', kind: 'hunts', year: 2023 }, [tables[1]])
    expect(hunts).toHaveLength(1)
    expect(hunts[0]).toMatchObject({ name: 'Lamborghini Countach', rarity: 'Super Treasure Hunt', release_year: 2023, casting_year: null })
  })

  it('gives stable ids and drops duplicate photos', () => {
    const set = finalise(casting.concat(casting))
    expect(set).toHaveLength(5)
    expect(set[0].id).toBe('001-porsche-911-gt3-rs-2016-common')
  })

  it('asks the wiki for a resized copy of each photo', () => {
    expect(sizedImageUrl('https://static.wikia.nocookie.net/hotwheels/images/8/88/A.jpg/revision/latest?cb=1'))
      .toBe('https://static.wikia.nocookie.net/hotwheels/images/8/88/A.jpg/revision/latest/scale-to-width-down/1024?cb=1')
  })
})

describe('scoring', () => {
  const label = { name: 'Porsche 911 GT3 RS', series: 'HW Exotics', casting_year: '2016', rarity: 'Common', line: 'mainline', price_band_inr: '150-200' }

  it('matches names on make and model and series on their words', () => {
    expect(nameMatches('Porsche 911 GT3 RS (2016)', 'Porsche 911 GT3 RS')).toBe(true)
    expect(nameMatches('Porsche', 'Porsche 911 GT3 RS')).toBe(false)
    expect(seriesMatches('Exotics', 'HW Exotics')).toBe(true)
    expect(seriesMatches('Then and Now', 'HW Exotics')).toBe(false)
  })

  it('does not score a field the app honestly left as Unknown', () => {
    const s = scoreOne({ name: 'Porsche 911 GT3 RS', series: 'Unknown', casting_year: 'Unknown', rarity: 'Common', line: 'Mainline' }, label, band)
    expect(s).toMatchObject({ name: true, rarity: true, line: true, price_band: true, series: null, casting_year: null })
  })

  it('counts a premium answer for a mainline car as wrong on rarity, line and price', () => {
    const s = scoreOne({ name: 'Porsche 911 GT3 RS', series: 'HW Exotics', casting_year: '2015', rarity: 'Premium', line: 'Premium' }, label, band)
    expect(s).toMatchObject({ rarity: false, line: false, price_band: false, series: true, casting_year: false })
  })

  it('summarises accuracy, coverage and the rarity confusion table', () => {
    const rs = [
      { label, car: { rarity: 'Common' }, score: { found: true, name: true, rarity: true, line: true, price_band: true, series: null, casting_year: null } },
      { label: Object.assign({}, label, { rarity: 'Super Treasure Hunt' }), car: { rarity: 'Treasure Hunt' }, score: { found: true, name: true, rarity: false, line: true, price_band: false, series: true, casting_year: true } }
    ]
    const sum = summarise(rs)
    expect(sum.fields.rarity.accuracy).toBe(0.5)
    expect(sum.fields.series).toMatchObject({ scored: 1, coverage: 0.5 })
    expect(sum.confusion['Super Treasure Hunt']).toEqual({ 'Treasure Hunt': 1 })
    expect(markdownReport(sum, { model: 'm', date: 'd' })).toMatch(/\| Rarity \| 50% \| 2 \|/)
  })
})

describe('scorer fixes after the first run', () => {
  it('a different generation of the same car is a wrong name', () => {
    expect(nameMatches('Nissan Skyline GT-R (R32)', 'Nissan Skyline GT-R (R34)')).toBe(false)
    expect(nameMatches('Nissan Skyline GT-R R34', 'Nissan Skyline GT-R (R34)')).toBe(true)
    expect(nameMatches('Porsche 911 GT2 RS', 'Porsche 911 GT3 RS')).toBe(false)
    expect(nameMatches('Lamborghini Huracán LP 610-4', 'Lamborghini Huracan LP 610-4')).toBe(true)
  })

  it('a sample covers every rarity, spaced out, and is the same every time', () => {
    const items = []
    for (let i = 0; i < 60; i++) items.push({ id: 'c' + i, rarity: 'Common' })
    for (let i = 0; i < 20; i++) items.push({ id: 'p' + i, rarity: 'Premium' })
    for (let i = 0; i < 3; i++) items.push({ id: 's' + i, rarity: 'Super Treasure Hunt' })
    for (let i = 0; i < 10; i++) items.push({ id: 't' + i, rarity: 'Treasure Hunt' })
    const s = sampleEvenly(items, 20)
    expect(s).toHaveLength(20)
    const count = (r) => s.filter((x) => x.rarity === r).length
    expect(count('Super Treasure Hunt')).toBe(3)
    expect(count('Common')).toBeGreaterThanOrEqual(5)
    expect(s.filter((x) => x.rarity === 'Common').map((x) => x.id)).toContain('c30')
    expect(sampleEvenly(items, 20)).toEqual(s)
    expect(sampleEvenly(items, 0)).toHaveLength(items.length)
  })
})
