import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { isSignedByWaha } from '../src/lib/webhook-auth.ts'

const body = '{"event":"message","payload":{"fromMe":false,"body":"Yes, $450"}}'
const sign = (text: string, key: string) => createHmac('sha512', key).update(text).digest('hex')

test('accepts a message signed with our secret', () => {
  assert.equal(isSignedByWaha(body, sign(body, 'right'), 'right'), true)
})

test('refuses fake, changed or unsigned messages', () => {
  assert.equal(isSignedByWaha(body, sign(body, 'wrong'), 'right'), false)
  assert.equal(isSignedByWaha(body.replace('450', '1'), sign(body, 'right'), 'right'), false)
  assert.equal(isSignedByWaha(body, null, 'right'), false)
  assert.equal(isSignedByWaha(body, 'not hex', 'right'), false)
})

test('refuses everything when no secret is set', () => {
  assert.equal(isSignedByWaha(body, sign(body, ''), ''), false)
  assert.equal(isSignedByWaha(body, sign(body, ''), undefined), false)
})
