// The renter-facing price lines ("Rental", "Service fee", "Total"), built in
// one place so the listing, request, Pay and booking-detail screens can't
// disagree. The amounts come from @zoink/shared (quoteRental) before a booking
// exists, and from the booking's snapshot after.
import { quoteRental } from '@zoink/shared'
import type { PriceRow } from '../components/mockup/PriceTable'

export const SERVICE_FEE_INFO = 'Covers secure payments, deposit holds, verified students and dispute support.'

export type RenterCharge = {
  rental: number
  serviceFee: number
  /** What the renter pays, deposit excluded: rental + service fee. */
  total: number
}

export function money(value: number) {
  return `$${value.toFixed(2)}`
}

const cents = (value: number) => Math.round(value * 100)

/** What a booking charges the renter, from its snapshot. The total is what
 *  the payment actually charges (`chargedTotal` from the server), so a booking
 *  charged with the old sales tax shows the amount on the renter's statement
 *  without a tax line. Insurance is never sold (terms.md §12) but is still
 *  added if a row carries it. */
export function bookingCharge(booking: { totalPrice: number; renterFee?: number | null; insuranceFee: number; chargedTotal?: number | null }): RenterCharge {
  // A server from before the fee sends neither renterFee nor chargedTotal.
  const serviceFee = booking.renterFee ?? 0
  return {
    rental: booking.totalPrice,
    serviceFee,
    total: booking.chargedTotal ?? (cents(booking.totalPrice) + cents(serviceFee) + cents(booking.insuranceFee ?? 0)) / 100,
  }
}

/** What `rentalDays` days at `dailyPrice` would charge the renter. */
export function quoteCharge(dailyPrice: number, rentalDays: number): RenterCharge {
  const quote = quoteRental(dailyPrice, rentalDays)
  return { rental: quote.totalPrice, serviceFee: quote.renterFee, total: quote.chargedAtPickup }
}

/** The "Rental" and "Service fee" rows (the service fee with its info note),
 *  for a PriceTable whose total is `totalRow(charge)`. */
export function renterPriceRows(charge: RenterCharge, rentalLabel = 'Rental'): PriceRow[] {
  return [
    { label: rentalLabel, value: money(charge.rental) },
    { label: 'Service fee', value: money(charge.serviceFee), info: SERVICE_FEE_INFO },
  ]
}

export function totalRow(charge: RenterCharge, label = 'Total'): PriceRow {
  return { label, value: money(charge.total) }
}
