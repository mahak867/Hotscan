import { describe, it, expect } from 'vitest'
import { createHmac } from 'node:crypto'
import { timingSafeEqualHex, verifyRazorpaySignature } from '../../api/razorpay-webhook.js'

describe('timingSafeEqualHex', () => {
  it('compares strings exactly', () => {
    expect(timingSafeEqualHex('abcd', 'abcd')).toBe(true)
    expect(timingSafeEqualHex('abcd', 'abce')).toBe(false)
    expect(timingSafeEqualHex('abcd', 'abc')).toBe(false)
    expect(timingSafeEqualHex(null, 'abc')).toBe(false)
  })
})

describe('verifyRazorpaySignature', () => {
  const body = JSON.stringify({ event: 'payment.captured', payload: { id: 'pay_1' } })
  const secret = 'test-webhook-secret'
  const good = createHmac('sha256', secret).update(body).digest('hex')

  it('accepts the HMAC-SHA256 of the raw body', async () => {
    expect(await verifyRazorpaySignature(body, good, secret)).toBe(true)
  })
  it('rejects a tampered body, wrong secret or missing signature', async () => {
    expect(await verifyRazorpaySignature(body + ' ', good, secret)).toBe(false)
    expect(await verifyRazorpaySignature(body, good, 'other')).toBe(false)
    expect(await verifyRazorpaySignature(body, undefined, secret)).toBe(false)
  })
})
