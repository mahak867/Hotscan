import { describe, it, expect } from 'vitest'
import { classifyCar, verifiedYear, readEvidence } from '../../src/scan/classify.js'
import { reconcile, settleRarity, MAINLINE_MRP, parseRange } from '../../shared/pricing.js'
import { singleCarPrompts, multiCarPrompts } from '../../src/scan/prompts.js'
import { dbLookup } from '../../src/pricedb.js'

// The three cases below are real photos scanned on hotscan.in on 12 Dec 2026.
// Before this change all three came back "Premium, ₹800-1500".

describe('classifyCar: brand no longer decides rarity', () => {
  it('a loose mainline Lamborghini with plastic wheels is Common, not Premium', () => {
    const d = classifyCar({ name: 'Lamborghini Huracán LP 610-4', rarity: 'Premium', tires: 'plastic',
      paint_finish: 'enamel', packaging: 'loose', base_material: 'plastic', th_logo_visible: false,
      casting_year: '2016', condition: 'Very Good' })
    expect(d.rarity).toBe('Common')
    expect(d.line).toBe('Mainline')
    expect(d.casting_year).toBe('2015')
    expect(d._verifyHint).toMatch(/rubber/)
  })

  it('Spectraflame + rubber tyres with no TH in view is flagged as a likely Super Treasure Hunt', () => {
    const d = classifyCar({ name: 'Porsche 911 GT3 RS', tires: 'rubber', paint_finish: 'spectraflame',
      packaging: 'loose', base_material: 'unclear', th_logo_visible: false })
    expect(d.rarity).toBe('Super Treasure Hunt')
    expect(d._needsVerification).toBe(true)
    expect(d._verifyHint).toMatch(/TH/)
  })

  it('rubber tyres and a metal base make a Premium car', () => {
    const d = classifyCar({ name: 'Porsche 911 GT3 RS', tires: 'rubber', paint_finish: 'enamel',
      packaging: 'loose', base_material: 'metal', casting_year: '2023', condition: 'Mint on Card' })
    expect(d.rarity).toBe('Premium')
    expect(d.line).toBe('Premium')
    expect(d.casting_year).toBe('2016')
    expect(d.condition).toBe('Near Mint')
  })

  it('a visible TH logo with plastic wheels is a regular Treasure Hunt', () => {
    expect(classifyCar({ name: 'Bone Shaker', tires: 'plastic', th_logo_visible: true }).rarity).toBe('Treasure Hunt')
  })

  it('a visible TH with Spectraflame and rubber is a confirmed Super Treasure Hunt', () => {
    const d = classifyCar({ name: 'Bone Shaker', tires: 'rubber', paint_finish: 'spectraflame', th_logo_visible: 'true' })
    expect(d.rarity).toBe('Super Treasure Hunt')
    expect(d._needsVerification).toBeFalsy()
  })

  it('premium card packaging makes a Premium car even when tyres are unclear', () => {
    expect(classifyCar({ name: 'Nissan Skyline GT-R (R34)', packaging: 'premium_card' }).rarity).toBe('Premium')
  })

  it('red stripe tyres are Vintage; an error claim always needs checking', () => {
    expect(classifyCar({ name: 'Custom Camaro', tires: 'redline' }).rarity).toBe('Vintage')
    const e = classifyCar({ name: 'Twin Mill', rarity: 'Error Car' })
    expect(e.rarity).toBe('Error Car')
    expect(e._needsVerification).toBe(true)
  })

  it('reads older free-text answers', () => {
    expect(readEvidence({ wheel_type: 'Real Riders rubber 5-spoke' }).tires).toBe('rubber')
    expect(readEvidence({ color: 'Spectraflame Blue' }).paint).toBe('spectraflame')
  })
})

describe('verifiedYear', () => {
  it('returns only years we have verified', () => {
    expect(verifiedYear('Bone Shaker')).toBe('2006')
    expect(verifiedYear("'69 Twin Mill")).toBe('1969')
    expect(verifiedYear('Porsche 911 GT3 RS (2019 Factory Fresh)')).toBe('2016')
    expect(verifiedYear('Some Unknown Casting')).toBe('Unknown')
  })
  it('does not give a later casting the year of the original', () => {
    expect(verifiedYear('Twin Mill III')).toBe('Unknown')
    expect(verifiedYear('Deora II')).toBe('Unknown')
  })
})

// Pricing moved to shared/pricing.js (one set of rules for the app and the
// price endpoint). These keep the original intent of the reconcilePrice tests.
describe('pricing after classification', () => {
  it('a rare version is not priced at the everyday catalogue price', () => {
    // The mainline Bone Shaker row does not answer for a Super Treasure Hunt...
    expect(dbLookup('Bone Shaker', 'Super Treasure Hunt')).toBeNull()
    // ...so it is priced from the Super Treasure Hunt range, far above mainline.
    const d = reconcile({ name: 'Bone Shaker', rarity: 'Super Treasure Hunt' }, {})
    expect(d.estimated).toBe(true)
    expect(parseRange(d.india_collector_inr)[0]).toBeGreaterThanOrEqual(3500)
  })
  it('keeps the catalogue price for an everyday car', () => {
    const row = dbLookup('Bone Shaker', 'Common')
    const d = reconcile({ name: 'Bone Shaker', rarity: 'Common' }, row)
    expect(d.india_collector_inr).toBe(row.india_collector_inr.replace(/₹/g, ''))
    expect(d.clamped).toBe(false)
  })
  it('keeps a live price', () => {
    const d = reconcile({ rarity: 'Premium', tires: 'rubber' }, { india_retail_inr: '₹900-1200', india_collector_inr: '₹1800-2600' })
    expect(d.india_collector_inr).toBe('1800-2600')
  })
  it('fills a range when there is no price at all', () => {
    expect(reconcile({ rarity: 'Common' }, {}).india_retail_inr).toBe(MAINLINE_MRP)
  })
  it('a Premium decided from a metal base or premium card survives the pricing step', () => {
    const metal = classifyCar({ name: 'Porsche 911 GT3 RS', tires: 'unclear', base_material: 'metal', packaging: 'loose' })
    expect(metal.rarity).toBe('Premium')
    expect(settleRarity(metal)).toBe('Premium')
    expect(settleRarity({ name: 'BMW M3', rarity: 'Premium', packaging: 'premium_card' })).toBe('Premium')
  })
})

describe('prompts', () => {
  it('no longer tell the model that brands are Premium', () => {
    const all = JSON.stringify([singleCarPrompts(), multiCarPrompts(1), multiCarPrompts(3)])
    expect(all).not.toMatch(/KNOWN PREMIUM/i)
    expect(all).toMatch(/th_logo_visible/)
    expect(multiCarPrompts(3).usr).toMatch(/image_index/)
    expect(multiCarPrompts(1).usr).not.toMatch(/image_index/)
  })
})
