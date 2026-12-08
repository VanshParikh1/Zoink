import test from 'node:test'
import assert from 'node:assert/strict'
import {
  COMMISSION_MIN_CENTS,
  COMMISSION_RATE,
  RENTER_FEE_MIN_CENTS,
  RENTER_FEE_RATE,
  calculateCommissionCents,
  calculateRenterFee,
  calculateRenterFeeCents,
  renterFeeShareOfRefundCents,
} from '../src/commission'
import { quoteRental } from '../src/pricing'

// The two fees on a rental. Like money.test.ts, these pin business rules: a
// failure means the revenue model changed, which needs a product decision and
// a terms update (legal/terms.md section 10), not a test edit.

const cents = (value: number) => Math.round(value * 100)

/** Who ends up with what on a rental, in cents. */
function split(dailyPrice: number, days: number, deposit = 0) {
  const q = quoteRental(dailyPrice, days, deposit)
  const renterPays = cents(q.chargedAtPickup)
  const lenderGets = cents(q.ownerPayout)
  return { q, renterPays, lenderGets, zoinkGets: renterPays - lenderGets }
}

test('the renter fee is 7.5% of the rental price with a $1.00 minimum', () => {
  assert.equal(RENTER_FEE_RATE, 0.075)
  assert.equal(RENTER_FEE_MIN_CENTS, 100)
  assert.equal(COMMISSION_RATE, 0.15)
  assert.equal(COMMISSION_MIN_CENTS, 200)
})

test('$40 rental: renter pays $43, lender gets $34, Zoink gets $9', () => {
  const { q, renterPays, lenderGets, zoinkGets } = split(20, 2)
  assert.equal(q.totalPrice, 40)
  assert.equal(q.renterFee, 3)
  assert.equal(q.commissionAmount, 6)
  assert.equal(renterPays, 4300)
  assert.equal(lenderGets, 3400)
  assert.equal(zoinkGets, 900)
})

test('$5 rental: renter pays $6, lender gets $3, Zoink gets $3', () => {
  const { q, renterPays, lenderGets, zoinkGets } = split(5, 1)
  assert.equal(q.renterFee, 1, '7.5% would be $0.38: the $1 minimum applies')
  assert.equal(q.commissionAmount, 2, '15% would be $0.75: the $2 minimum applies')
  assert.equal(renterPays, 600)
  assert.equal(lenderGets, 300)
  assert.equal(zoinkGets, 300)
})

test('the $1 minimum: 7.5% reaches $1.00 at a $13.33 rental', () => {
  // 7.5% of $13.33 is 99.975 cents -> 100 half-up: exactly the minimum.
  assert.equal(calculateRenterFeeCents(1333), 100)
  // $13.00 -> 97.5 -> 98, lifted to the minimum.
  assert.equal(calculateRenterFeeCents(1300), 100)
  // $13.40 -> 100.5 -> 101: the percentage takes over.
  assert.equal(calculateRenterFeeCents(1340), 101)
  // Small rentals pay the minimum, which is not capped at the rental price.
  assert.equal(calculateRenterFeeCents(1), 100)
  assert.equal(calculateRenterFeeCents(500), 100)
  assert.equal(calculateRenterFeeCents(0), 0)
  assert.equal(calculateRenterFeeCents(-100), 0)
})

test('the $2 commission minimum is unchanged and still comes from the lender', () => {
  assert.equal(calculateCommissionCents(1000), 200, '15% of $10 is $1.50: the minimum applies')
  assert.equal(calculateCommissionCents(1333), 200)
  assert.equal(calculateCommissionCents(1340), 201)
  // On a $10 rental the lender gets $8 and the renter pays $11.
  const { renterPays, lenderGets } = split(10, 1)
  assert.equal(renterPays, 1100)
  assert.equal(lenderGets, 800)
})

test('rounding: half a cent rounds up, in integer arithmetic', () => {
  // $20.20 x 7.5% = 151.5 cents -> $1.52.
  assert.equal(calculateRenterFeeCents(2020), 152)
  assert.equal(calculateRenterFee(20.2), 1.52)
  // $20.10 x 7.5% = 150.75 -> $1.51; $20.06 x 7.5% = 150.45 -> $1.50.
  assert.equal(calculateRenterFeeCents(2010), 151)
  assert.equal(calculateRenterFeeCents(2006), 150)
  // The listing cap x the longest rental: $7,000 -> $525.
  assert.equal(calculateRenterFeeCents(700_000), 52_500)
})

test('no fee on deposits: the deposit changes neither fee nor the total charged', () => {
  const without = quoteRental(20, 2, 0)
  const withDeposit = quoteRental(20, 2, 500)
  assert.equal(withDeposit.renterFee, without.renterFee)
  assert.equal(withDeposit.commissionAmount, without.commissionAmount)
  assert.equal(withDeposit.chargedAtPickup, 43, 'the deposit is a separate hold')
  assert.equal(withDeposit.depositAmount, 500)
})

test('the fees are never charged on each other: both come from the rental price alone', () => {
  for (const rentalCents of [100, 500, 1333, 4000, 9999, 123_456]) {
    const q = quoteRental(rentalCents / 100, 1)
    assert.equal(cents(q.renterFee), calculateRenterFeeCents(rentalCents))
    assert.equal(cents(q.commissionAmount), calculateCommissionCents(rentalCents))
    // Renter pays rental + fee; lender gets rental - commission; Zoink the two fees.
    assert.equal(cents(q.chargedAtPickup) - cents(q.ownerPayout), cents(q.renterFee) + cents(q.commissionAmount))
  }
})

test('a refund returns the same share of the service fee', () => {
  // Half of a $43 charge: $1.50 of the $3 fee.
  assert.equal(renterFeeShareOfRefundCents(2150, 4300, 300), 150)
  // A full refund (or more, defensively) returns the whole fee.
  assert.equal(renterFeeShareOfRefundCents(4300, 4300, 300), 300)
  assert.equal(renterFeeShareOfRefundCents(5000, 4300, 300), 300)
  // Rounded half-up: $10 of $43 is 69.77 cents of fee -> 70.
  assert.equal(renterFeeShareOfRefundCents(1000, 4300, 300), 70)
  // Nothing refunded, or a booking from before the fee: none of it.
  assert.equal(renterFeeShareOfRefundCents(0, 4300, 300), 0)
  assert.equal(renterFeeShareOfRefundCents(2000, 4000, 0), 0)
})
