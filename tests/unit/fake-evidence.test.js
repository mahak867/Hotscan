// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'

// scanner.js pulls in browser-only modules; stub them so the pure verdict rules can be tested.
vi.mock('../../src/groq.js', () => ({}))
vi.mock('../../src/collection.js', () => ({ addCarToCollection: () => {} }))
vi.mock('../../src/utils.js', async (orig) => ({ ...(await orig()), showToast: () => {} }))
const { enforceFakeEvidence } = await import('../../src/scanner.js')

const strong = {
  base_visible: true, base_text_readable: 'Yes, clearly', image_quality: 'Good',
  good_signs: ['crisp tampo', 'correct wheels', 'Mattel base stamp'], red_flags: [],
}

describe('enforceFakeEvidence', () => {
  it('normalises unknown verdicts to Cannot Determine', () => {
    expect(enforceFakeEvidence({ verdict: 'Real!!' }).verdict).toBe('Cannot Determine')
    expect(enforceFakeEvidence(null).verdict).toBe('Cannot Determine')
  })
  it('keeps Authentic only with a readable base, good image and 3+ good signs', () => {
    const d = enforceFakeEvidence({ ...strong, verdict: 'Authentic' })
    expect(d.verdict).toBe('Authentic')
    expect(d._baseConfirmed).toBe(true)
  })
  it('strips base-related claims when the base was not readable', () => {
    const d = enforceFakeEvidence({ ...strong, verdict: 'Authentic', base_text_readable: false,
      features_checked: ['Base rivets', 'paint'] })
    expect(d.good_signs).toEqual(['crisp tampo', 'correct wheels'])
    expect(d.features_checked).toEqual(['paint'])
    expect(d.verdict).toBe('Likely Authentic')
  })
  it('downgrades Likely Authentic on poor or missing image quality', () => {
    expect(enforceFakeEvidence({ ...strong, verdict: 'Likely Authentic', image_quality: 'Poor - blurry' }).verdict)
      .toBe('Cannot Determine')
    expect(enforceFakeEvidence({ ...strong, verdict: 'Authentic', image_quality: undefined }).verdict)
      .toBe('Cannot Determine')
  })
  it('requires a red flag for any fake verdict', () => {
    expect(enforceFakeEvidence({ verdict: 'Definitely Fake', image_quality: 'Good' }).verdict).toBe('Cannot Determine')
    expect(enforceFakeEvidence({ verdict: 'Likely Fake', red_flags: ['wrong font'], image_quality: 'Good' }).verdict)
      .toBe('Likely Fake')
  })
  it('softens Definitely Fake to Likely Fake on a poor photo', () => {
    expect(enforceFakeEvidence({ verdict: 'Definitely Fake', red_flags: ['no base stamp'], image_quality: 'poor' }).verdict)
      .toBe('Likely Fake')
  })
  it('drops non-string list entries and the model-provided is_authentic flag', () => {
    const d = enforceFakeEvidence({ verdict: 'Likely Fake', red_flags: ['x', 3, '  ', null], is_authentic: true })
    expect(d.red_flags).toEqual(['x'])
    expect('is_authentic' in d).toBe(false)
  })
})
