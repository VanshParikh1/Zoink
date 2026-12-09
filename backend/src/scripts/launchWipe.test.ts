import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_KEEP_EMAIL, parseKeepArg, tablesToTruncate } from './launchWipe'

describe('launchWipe', () => {
  it('keeps the migration history and users tables out of the truncate', () => {
    assert.deepEqual(tablesToTruncate(['users', 'bookings', '_prisma_migrations', 'listings']), ['bookings', 'listings'])
  })

  it('defaults the kept account and normalises --keep', () => {
    assert.equal(parseKeepArg([]), DEFAULT_KEEP_EMAIL)
    assert.equal(parseKeepArg(['--keep= Someone@Mail.UToronto.ca ']), 'someone@mail.utoronto.ca')
    assert.throws(() => parseKeepArg(['--keep=nope']))
  })
})
