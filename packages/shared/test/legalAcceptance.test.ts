import test from 'node:test'
import assert from 'node:assert/strict'
import { needsLegalReacceptance, TERMS_VERSION, PRIVACY_VERSION } from '../src'

test('current versions need no re-acceptance', () => {
  assert.equal(needsLegalReacceptance(TERMS_VERSION, PRIVACY_VERSION), false)
})

test('Terms 1.0 still counts after the 1.1 bump', () => {
  assert.equal(TERMS_VERSION, '1.1')
  assert.equal(needsLegalReacceptance('1.0', PRIVACY_VERSION), false)
})

test('missing or unknown versions need acceptance', () => {
  assert.equal(needsLegalReacceptance(null, PRIVACY_VERSION), true)
  assert.equal(needsLegalReacceptance('0.9', PRIVACY_VERSION), true)
  assert.equal(needsLegalReacceptance(TERMS_VERSION, null), true)
})
