// Zoink's fees on a rental, shared so the app can preview what an owner keeps
// and what a renter pays with exactly the backend's math
// (backend/src/services/paymentService.ts wraps these for Prisma.Decimal inputs).

// Commission: a flat 15% of the rental subtotal (daily price x days), with a
// $2.00 minimum per rental, taken from the owner's payout. Deposits are never
// commissioned. The commission is computed once, at booking-request time,
// alongside every other snapshotted price field (see createBooking() in
// bookingService.ts); it is never recomputed for an existing booking.
export const COMMISSION_RATE = 0.15
export const COMMISSION_MIN_CENTS = 200

// Renter service fee: 7.5% of the same rental subtotal, $1.00 minimum, added on
// top of what the renter pays. Never charged on the deposit, and never on the
// commission (both fees are worked out from the rental subtotal alone).
// Snapshotted on the booking at request time, like the commission.
export const RENTER_FEE_RATE = 0.075
export const RENTER_FEE_MIN_CENTS = 100

/** Whole cents in a dollar amount that is already rounded to the cent. */
export function dollarsToCents(value: number) {
  return Math.round(value * 100)
}

/** `cents x rate`, rounded half-up to a whole cent in integer arithmetic. The
 *  rate goes in as basis points (0.125 -> 1250), so an exact half cent always
 *  rounds up; the float formula this replaced (Math.round(x * rate * 100))
 *  rounded some exact half cents down, depending on how the product landed in
 *  binary. */
export function applyRateHalfUp(cents: number, rate: number) {
  const basisPoints = Math.round(rate * 10_000)
  return Math.floor((cents * basisPoints + 5_000) / 10_000)
}

/** The commission in whole cents on a rental subtotal in whole cents: 15%
 *  half-up, at least $2.00, and never more than the subtotal itself (a rental
 *  under $2 is commissioned at its full subtotal, so the owner keeps $0). */
export function calculateCommissionCents(subtotalCents: number) {
  if (subtotalCents <= 0) return 0
  const percentage = applyRateHalfUp(subtotalCents, COMMISSION_RATE)
  return Math.min(subtotalCents, Math.max(COMMISSION_MIN_CENTS, percentage))
}

/** The commission in dollars on a rental subtotal in dollars. */
export function calculateCommission(totalPrice: number) {
  return calculateCommissionCents(dollarsToCents(totalPrice)) / 100
}

/** What the owner keeps of a rental subtotal: the subtotal minus the commission. */
export function calculateOwnerPayout(totalPrice: number) {
  const cents = dollarsToCents(totalPrice)
  return (cents - calculateCommissionCents(cents)) / 100
}

/** The renter's service fee in whole cents on a rental subtotal in whole cents:
 *  7.5% half-up, at least $1.00. Charged on top of the rent, so unlike the
 *  commission it is not capped at the subtotal. */
export function calculateRenterFeeCents(subtotalCents: number) {
  if (subtotalCents <= 0) return 0
  return Math.max(RENTER_FEE_MIN_CENTS, applyRateHalfUp(subtotalCents, RENTER_FEE_RATE))
}

/** The renter's service fee in dollars on a rental subtotal in dollars. */
export function calculateRenterFee(totalPrice: number) {
  return calculateRenterFeeCents(dollarsToCents(totalPrice)) / 100
}

/** The service-fee share of a refund of `refundCents` out of a charge of
 *  `chargedCents` that included `renterFeeCents` of service fee: the same
 *  proportion of the fee as the refund is of the charge, rounded half-up and
 *  never more than the fee. A full refund returns the whole fee. */
export function renterFeeShareOfRefundCents(refundCents: number, chargedCents: number, renterFeeCents: number) {
  if (refundCents <= 0 || chargedCents <= 0 || renterFeeCents <= 0) return 0
  if (refundCents >= chargedCents) return renterFeeCents
  return Math.min(renterFeeCents, Math.floor((2 * refundCents * renterFeeCents + chargedCents) / (2 * chargedCents)))
}

/** True when the $2 minimum (not 15%) set the commission on this subtotal. */
export function commissionIsMinimum(totalPrice: number) {
  const cents = dollarsToCents(totalPrice)
  return cents > 0 && calculateCommissionCents(cents) > applyRateHalfUp(cents, COMMISSION_RATE)
}
