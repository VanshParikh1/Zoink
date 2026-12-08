import test, { describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  assertDepositRentalLength,
  assertPaymentWindowOpen,
  ensureValidBookingDates,
  getRentalDays,
  roundCurrency,
  MAX_RENTAL_DAYS,
  retryOnceOnLockConflict,
} from './bookingUtils'
import { calculateRenterFee, quoteRental, rentalDayCount } from '@zoink/shared'
import { calculateCommission, calculateOwnerPayout } from './paymentService'

test('roundCurrency rounds to cents', () => {
  assert.equal(roundCurrency(10.555), 10.56)
  assert.equal(roundCurrency(10.554), 10.55)
})

test('getRentalDays counts both start and end dates', () => {
  const start = new Date('2026-04-27T00:00:00.000Z')
  const sameDayEnd = new Date('2026-04-27T00:00:00.000Z')
  const nextDayEnd = new Date('2026-04-28T00:00:00.000Z')

  assert.equal(getRentalDays(start, sameDayEnd), 1)
  assert.equal(getRentalDays(start, nextDayEnd), 2)
})

test('ensureValidBookingDates rejects invalid ranges and invalid dates', () => {
  assert.throws(
    () => ensureValidBookingDates(new Date('2026-04-28T00:00:00.000Z'), new Date('2026-04-27T00:00:00.000Z')),
    /Start and end dates are invalid\./
  )
  assert.throws(
    () => ensureValidBookingDates(new Date('invalid'), new Date('2026-04-27T00:00:00.000Z')),
    /Start and end dates are invalid\./
  )
})

test('ensureValidBookingDates rejects a range longer than MAX_RENTAL_DAYS', () => {
  const start = new Date('2026-04-01T00:00:00.000Z')
  const tooLongEnd = new Date('2026-04-08T00:00:00.000Z') // 8-day range (day 1 through day 8)

  assert.equal(getRentalDays(start, tooLongEnd), MAX_RENTAL_DAYS + 1)
  assert.throws(
    () => ensureValidBookingDates(start, tooLongEnd),
    new RegExp(`cannot exceed ${MAX_RENTAL_DAYS} days`)
  )
})

test('ensureValidBookingDates accepts a range of exactly MAX_RENTAL_DAYS', () => {
  const start = new Date('2026-04-01T00:00:00.000Z')
  const exactEnd = new Date('2026-04-07T00:00:00.000Z') // 7-day range

  assert.equal(getRentalDays(start, exactEnd), MAX_RENTAL_DAYS)
  assert.doesNotThrow(() => ensureValidBookingDates(start, exactEnd))
})

test('MAX_RENTAL_DAYS is 7 (contract limit)', () => {
  assert.equal(MAX_RENTAL_DAYS, 7)
})

test('getRentalDays agrees with the app\'s calendar-day count across DST changes', () => {
  // The request screen sends midnight UTC of each picked day; the server and
  // the app (@zoink/shared rentalDayCount) must count the same days.
  const ranges: [string, string][] = [
    ['2026-03-06T00:00:00.000Z', '2026-03-10T00:00:00.000Z'], // spring forward inside
    ['2026-10-29T00:00:00.000Z', '2026-11-04T00:00:00.000Z'], // fall back inside
    ['2026-12-28T00:00:00.000Z', '2027-01-03T00:00:00.000Z'], // year boundary
  ]
  for (const [start, end] of ranges) {
    assert.equal(getRentalDays(new Date(start), new Date(end)), rentalDayCount(start, end))
  }
})

test('the server snapshots exactly the quote the request screen previews', () => {
  // createBooking prices a booking with @zoink/shared quoteRental; this pins
  // that it equals the formulas it used before (daily x days rounded to the
  // cent, flat 15% commission with a $2 minimum, 7.5% renter fee with a $1
  // minimum, no sales tax since D-2).
  for (const dailyPrice of [0.01, 4.99, 15, 19.99, 20, 20.01, 33.33, 50, 50.01, 999.99]) {
    for (let days = 1; days <= MAX_RENTAL_DAYS; days += 1) {
      const q = quoteRental(dailyPrice, days, 25)
      const total = roundCurrency(dailyPrice * days)
      assert.equal(q.totalPrice, total)
      assert.equal(q.commissionAmount, calculateCommission(total))
      assert.equal(q.ownerPayout, calculateOwnerPayout(total))
      assert.equal(q.renterFee, calculateRenterFee(total))
      assert.equal(q.chargedAtPickup, roundCurrency(total + calculateRenterFee(total)))
      assert.equal(q.depositAmount, 25)
    }
  }
})

test('a rental of a listing with a deposit is at most 3 days', () => {
  assert.doesNotThrow(() => assertDepositRentalLength(50, 3))
  assert.doesNotThrow(() => assertDepositRentalLength(0, 7), 'no deposit: the usual 7-day limit applies')
  assert.throws(() => assertDepositRentalLength(50, 4), { statusCode: 400, message: 'Rentals with a deposit can be at most 3 days.' })
})

test('a booking with a deposit can be paid from 00:00 Toronto time on the day it starts', () => {
  const booking = { depositAmount: '50.00', startDate: new Date('2026-11-10T00:00:00.000Z') }
  // Opens 00:00 EST Nov 10 = 05:00 UTC; the day before is refused.
  for (const early of ['2026-11-09T05:00:00.000Z', '2026-11-10T04:59:00.000Z']) {
    assert.throws(() => assertPaymentWindowOpen(booking, Date.parse(early)), (error: any) => {
      assert.equal(error.statusCode, 409)
      assert.match(error.message, /^You can pay from Nov 10, 12:00\sAM\.$/)
      return true
    })
  }
  assert.doesNotThrow(() => assertPaymentWindowOpen(booking, Date.parse('2026-11-10T05:00:00.000Z')))
  // Without a deposit: from 72 h before 00:00 EST Nov 10 = 05:00 UTC Nov 7 (P2-4).
  assert.throws(() => assertPaymentWindowOpen({ ...booking, depositAmount: 0 }, Date.parse('2026-11-07T04:59:59.000Z')), { statusCode: 409 })
  assert.doesNotThrow(() => assertPaymentWindowOpen({ ...booking, depositAmount: 0 }, Date.parse('2026-11-07T05:00:00.000Z')))
  // Once the start day has ended (00:00 EST Nov 11) nothing can be paid, deposit or not.
  for (const depositAmount of ['50.00', 0]) {
    assert.doesNotThrow(() => assertPaymentWindowOpen({ ...booking, depositAmount }, Date.parse('2026-11-11T04:59:59.000Z')))
    assert.throws(() => assertPaymentWindowOpen({ ...booking, depositAmount }, Date.parse('2026-11-11T05:00:00.000Z')), { statusCode: 400 })
  }
})

describe('retryOnceOnLockConflict (P3-5)', () => {
  const deadlock = Object.assign(new Error('Raw query failed. Code: `40P01`. Message: `deadlock detected`'), { code: 'P2010' })

  test('a deadlock is retried once and the retry result returned', async () => {
    let calls = 0
    const result = await retryOnceOnLockConflict(async () => {
      calls += 1
      if (calls === 1) throw deadlock
      return 'ok'
    })
    assert.deepEqual([result, calls], ['ok', 2])
  })

  test('a second lock conflict is a 409, not a 500', async () => {
    let calls = 0
    await assert.rejects(
      retryOnceOnLockConflict(async () => {
        calls += 1
        throw calls === 1 ? deadlock : Object.assign(new Error('write conflict'), { code: 'P2034' })
      }),
      (err: any) => err.statusCode === 409
    )
    assert.equal(calls, 2)
  })

  test('other errors are not retried', async () => {
    let calls = 0
    await assert.rejects(retryOnceOnLockConflict(async () => {
      calls += 1
      throw new Error('boom')
    }), /boom/)
    assert.equal(calls, 1)
  })
})
