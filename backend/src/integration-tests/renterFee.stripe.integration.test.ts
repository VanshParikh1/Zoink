/**
 * Integration Tests — renter service fee against real Stripe TEST mode
 * =====================================================================
 * Walks a $40 rental through the real services and Stripe test mode:
 * request (snapshot) → Pay (PaymentIntent) → capture at pickup → payout
 * transfer, and a dispute refund of part or all of the rent.
 *
 * How the money moves (separate charges and transfers): the platform charges
 * the renter rental + service fee on its own account, and later transfers the
 * owner rental − commission. Zoink keeps the difference, commission + service
 * fee, without a separate fee object: application_fee_amount only exists on
 * destination/direct charges, which Zoink does not use (the deposit hold, the
 * capture at pickup and the post-return payout all depend on the platform
 * holding the charge). So these tests pin "what Zoink keeps" as
 * charge − refunds − transfer, and check the charge carries no
 * application_fee_amount or transfer_data.
 *
 * Needs Stripe test mode and DEV_STRIPE_ACCOUNT_ID (a Connect test account)
 * in .env.test; skipped otherwise. setup.ts refuses anything but sk_test_.
 */
import test, { after, before, beforeEach, describe } from 'node:test'
import assert from 'node:assert/strict'
import { BookingStatus, PaymentStatus } from '@prisma/client'
import {
  truncateAllTables,
  createTestUser,
  createTestListing,
  futureDates,
  getTestPrisma,
  disconnectTestPrisma,
  checkStripeConnectivity,
} from './setup'
import { createBooking, createPaymentIntentForBooking } from '../services/bookingService'
import { createDispute, resolveDispute } from '../services/disputeService'
import { releaseDuePayouts } from '../services/cleanupJob'
import { capturePaymentIntent, chargeIdOf } from '../services/paymentService'

const ACCOUNT = process.env.DEV_STRIPE_ACCOUNT_ID
let skipReason: string | null = null

function stripe() {
  const Stripe = require('stripe')
  return new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2025-04-30.basil' })
}

before(async () => {
  if (!ACCOUNT) skipReason = 'needs DEV_STRIPE_ACCOUNT_ID (a Connect test account)'
  else if (!(await checkStripeConnectivity())) skipReason = 'Stripe test mode unreachable'
})

beforeEach(async () => {
  await truncateAllTables()
})

after(async () => {
  await disconnectTestPrisma()
})

const DAY_MS = 24 * 60 * 60 * 1000

/** A $40 rental ($20/day x 2 days) requested, paid and captured at pickup,
 *  then marked COMPLETED `completedHoursAgo` hours ago. Returns the ids, the
 *  captured charge and the response the renter got at request time. */
async function paidAndCapturedRental(completedHoursAgo: number) {
  const s = stripe()
  const db = getTestPrisma()
  const owner = await createTestUser({ firstName: 'Owner', stripeAccountId: ACCOUNT })
  const renter = await createTestUser({ firstName: 'Renter' })
  const { id: listingId } = await createTestListing(owner.id, { dailyPrice: 20, itemValue: 200, depositAmount: 0 })
  const { startDate, endDate } = futureDates(1, 2)

  const requested = await createBooking(renter.id, { listingId, startDate: new Date(startDate), endDate: new Date(endDate) })

  // The owner accepts; then the renter pays (PaymentSheet confirms the intent).
  await db.booking.update({ where: { id: requested.id }, data: { status: BookingStatus.ACCEPTED } })
  const paid = await createPaymentIntentForBooking(requested.id, renter.id)
  const intentId = paid.stripePaymentIntentId!
  await s.paymentIntents.confirm(intentId, {
    payment_method: 'pm_card_bypassPending',
    return_url: 'https://example.com/stripe-redirect',
  })

  // Pickup: the rent + service fee is captured.
  const row = await db.booking.findUniqueOrThrow({ where: { id: requested.id } })
  const captured = await capturePaymentIntent(row)
  const chargeId = chargeIdOf(captured)!
  await db.booking.update({
    where: { id: requested.id },
    data: {
      status: BookingStatus.COMPLETED,
      paymentStatus: PaymentStatus.PAYOUT_PENDING,
      paidAt: new Date(),
      completedAt: new Date(Date.now() - completedHoursAgo * 60 * 60 * 1000),
      stripeChargeId: chargeId,
    },
  })

  return { owner, renter, bookingId: requested.id, requested, intentId, captured, chargeId }
}

async function backdateCompletion(bookingId: string) {
  await getTestPrisma().booking.update({ where: { id: bookingId }, data: { completedAt: new Date(Date.now() - 2 * DAY_MS) } })
}

describe('renter service fee, real Stripe test mode', () => {
  test('$40 rental: the renter is charged $43, the owner is sent $34, Zoink keeps $9', async (t) => {
    if (skipReason) return t.skip(skipReason)
    const s = stripe()
    const { bookingId, requested, intentId, captured, chargeId } = await paidAndCapturedRental(48)

    // The request snapshotted both fees from the rental price alone.
    assert.equal(requested.totalPrice, 40)
    assert.equal(requested.renterFee, 3)
    assert.equal(requested.commissionAmount, 6)
    assert.equal(requested.ownerPayout, 34)
    const row = await getTestPrisma().booking.findUniqueOrThrow({ where: { id: bookingId } })
    assert.equal(row.renterFeeCents, 300)

    // The PaymentIntent: rental + service fee, on the platform's own account.
    const intent = await s.paymentIntents.retrieve(intentId)
    assert.equal(intent.amount, 4300)
    assert.equal(intent.application_fee_amount, null, 'separate charges and transfers: no application fee object')
    assert.equal(intent.transfer_data, null)
    assert.equal(intent.metadata.rentalCents, '4000')
    assert.equal(intent.metadata.renterFeeCents, '300')
    assert.equal(intent.metadata.commissionCents, '600')
    assert.equal(intent.metadata.platformFeeCents, '900', 'commission + service fee')
    assert.equal(captured.amount_received, 4300)

    // The payout: rental − commission, drawn from that charge.
    const result = await releaseDuePayouts({ bookingId })
    assert.equal(result.paid, 1)
    const paidOut = await getTestPrisma().booking.findUniqueOrThrow({ where: { id: bookingId } })
    const transfer = await s.transfers.retrieve(paidOut.stripeTransferId!)
    assert.equal(transfer.amount, 3400)
    assert.equal(transfer.destination, ACCOUNT)
    assert.equal(typeof transfer.source_transaction === 'string' ? transfer.source_transaction : transfer.source_transaction?.id, chargeId)

    // What Zoink keeps: commission + service fee, and nothing else.
    const charge = await s.charges.retrieve(chargeId)
    assert.equal(charge.amount - charge.amount_refunded - transfer.amount, 600 + 300)
  })

  test('a partial rent refund returns the same share of the service fee, out of what Zoink keeps', async (t) => {
    if (skipReason) return t.skip(skipReason)
    const s = stripe()
    const { renter, bookingId, intentId, chargeId } = await paidAndCapturedRental(1)
    const admin = await createTestUser({ firstName: 'Admin', role: 'ADMIN' })

    // Half the charge back to the renter: $21.50, of which $1.50 is service fee.
    const dispute = await createDispute(bookingId, renter.id, 'ITEM_NOT_AS_DESCRIBED', 'Missing the charger, worth half.')
    await resolveDispute(dispute.id, admin.id, 'RESOLVED_REFUND', 'Half back.', 2150, 'RENT')

    const refunds = await s.refunds.list({ payment_intent: intentId })
    assert.equal(refunds.data.length, 1)
    assert.equal(refunds.data[0].amount, 2150)
    assert.equal(refunds.data[0].metadata.renterFeeRefundCents, '150')

    const resolved = await getTestPrisma().bookingEvent.findFirstOrThrow({ where: { bookingId, type: 'DISPUTE_RESOLVED' } })
    assert.equal((resolved.metadata as any).renterFeeRefundCents, 150)

    // The owner gets their proportional share: $34 x (43 − 21.50) / 43 = $17.
    await backdateCompletion(bookingId)
    const result = await releaseDuePayouts({ bookingId })
    assert.equal(result.paid, 1)
    const paidOut = await getTestPrisma().booking.findUniqueOrThrow({ where: { id: bookingId } })
    const transfer = await s.transfers.retrieve(paidOut.stripeTransferId!)
    assert.equal(transfer.amount, 1700)

    // Zoink keeps half its $9: the refunded $1.50 of service fee (and $3 of
    // commission) came out of Zoink's share, not the owner's.
    const charge = await s.charges.retrieve(chargeId)
    assert.equal(charge.amount_refunded, 2150)
    const kept = charge.amount - charge.amount_refunded - transfer.amount
    assert.equal(kept, 450)
    assert.equal(kept, (600 - 300) + (300 - 150))
  })

  test('a full rent refund returns the whole service fee and pays the owner nothing', async (t) => {
    if (skipReason) return t.skip(skipReason)
    const s = stripe()
    const { renter, bookingId, intentId } = await paidAndCapturedRental(1)
    const admin = await createTestUser({ firstName: 'Admin', role: 'ADMIN' })

    const dispute = await createDispute(bookingId, renter.id, 'ITEM_NOT_AS_DESCRIBED', 'Not what was listed.')
    await resolveDispute(dispute.id, admin.id, 'RESOLVED_REFUND', 'Full refund.', undefined, 'RENT')

    const refunds = await s.refunds.list({ payment_intent: intentId })
    assert.equal(refunds.data[0].amount, 4300, 'rental + service fee')
    assert.equal(refunds.data[0].metadata.renterFeeRefundCents, '300')

    await backdateCompletion(bookingId)
    await releaseDuePayouts({ bookingId })
    const closed = await getTestPrisma().booking.findUniqueOrThrow({ where: { id: bookingId } })
    assert.equal(closed.stripeTransferId, null)
    assert.ok(closed.payoutSentAt, 'closed out with nothing to send')
  })
})
