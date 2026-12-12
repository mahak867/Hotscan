import { describe, it, expect } from 'vitest'
import { classifyCar, reconcilePrice, verifiedYear, readEvidence } from '../../src/scan/classify.js'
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

describe('reconcilePrice', () => {
  it('a rare version is not priced at the everyday catalogue price', () => {
    const car = Object.assign({ name: 'Bone Shaker', rarity: 'Super Treasure Hunt' }, dbLookup('Bone Shaker'))
    const d = reconcilePrice(car)
    expect(d.india_collector_inr).toBe('₹4000-15000')
    expect(d.data_quality).toMatch(/Estimated/)
  })
  it('keeps the catalogue price for an everyday car', () => {
    const car = Object.assign({ name: 'Bone Shaker', rarity: 'Common' }, dbLookup('Bone Shaker'))
    expect(reconcilePrice(car).india_collector_inr).toBe(car.india_collector_inr)
  })
  it('keeps a live price', () => {
    const car = { rarity: 'Premium', india_retail_inr: '₹900-1200', india_collector_inr: '₹1800-2600' }
    expect(reconcilePrice(car).india_collector_inr).toBe('₹1800-2600')
  })
  it('fills a band when there is no price at all', () => {
    expect(reconcilePrice({ rarity: 'Common' }).india_retail_inr).toBe('₹150-200')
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

describe('classifyCar: tuned on the first accuracy run (12 Dec 2026)', () => {
  // The run read 23 of 32 plain mainline cars as Premium. A metal base was
  // enough to make a car Premium, but many mainline castings have one.
  it('a metal base with plastic wheels is a mainline car', () => {
    const d = classifyCar({ name: 'Porsche 911 GT3 RS', rarity: 'Premium', tires: 'plastic',
      paint_finish: 'enamel', packaging: 'loose', base_material: 'metal' })
    expect(d.rarity).toBe('Common')
    expect(d.line).toBe('Mainline')
    expect(d.rarity_reason).toMatch(/metal base/)
  })

  it('a metal base with tyres it cannot judge is a mainline car', () => {
    expect(classifyCar({ name: 'Bone Shaker', tires: 'unclear', base_material: 'metal', packaging: 'loose' }).rarity).toBe('Common')
  })

  it('Spectraflame and rubber on a metal base is still flagged as a likely Super Treasure Hunt', () => {
    const d = classifyCar({ name: 'Nissan Skyline GT-R (R34)', tires: 'rubber', paint_finish: 'spectraflame',
      packaging: 'loose', base_material: 'metal' })
    expect(d.rarity).toBe('Super Treasure Hunt')
    expect(d._needsVerification).toBe(true)
  })

  it('a Spectraflame car on a premium card stays Premium', () => {
    expect(classifyCar({ name: 'Bone Shaker', tires: 'rubber', paint_finish: 'spectraflame', packaging: 'premium_card' }).rarity).toBe('Premium')
  })

  it('finds a verified year whatever the punctuation', () => {
    expect(verifiedYear('Nissan Skyline GT-R R34')).toBe('2002')
    expect(verifiedYear('Nissan Skyline GTR (R34)')).toBe('2002')
    expect(verifiedYear('Lamborghini Huracán LP610-4')).toBe('2015')
    expect(verifiedYear('Nissan Skyline GT-R R33')).toBe('Unknown')
  })

  it('the prompt tells look-alike tyres and Skyline generations apart', () => {
    const { sys } = multiCarPrompts(1)
    expect(sys).toMatch(/only looks like a tyre/)
    expect(sys).toMatch(/side view never shows the base/i)
    expect(sys).toMatch(/R34 is short and angular/)
  })
})
