import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isAtBottom } from './scrollBottom'

test('not at bottom before layout is measured', () => {
  assert.equal(isAtBottom(0, 0, 0), false)
  assert.equal(isAtBottom(0, 500, 0), false)
})

test('content that fits the viewport counts as read', () => {
  assert.equal(isAtBottom(0, 500, 480), true)
  assert.equal(isAtBottom(0, 500, 540), true)
})

test('top of a long document is not the bottom', () => {
  assert.equal(isAtBottom(0, 500, 5000), false)
  assert.equal(isAtBottom(4000, 500, 5000), false)
})

test('exact bottom and fractional Android offsets register', () => {
  assert.equal(isAtBottom(4500, 500, 5000), true)
  assert.equal(isAtBottom(4499.6667, 500, 5000.3333), true)
})

test('a fling that stops a little short still registers', () => {
  assert.equal(isAtBottom(4460, 500, 5000), true)
  assert.equal(isAtBottom(4400, 500, 5000), false)
})

test('tolerance grows with tall viewports', () => {
  // 8% of 1000 = 80px
  assert.equal(isAtBottom(8925, 1000, 10000), true)
})
