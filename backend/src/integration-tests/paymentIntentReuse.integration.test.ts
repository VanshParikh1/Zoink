/**
 * Integration Tests — Pay retries reuse or retire the previous PaymentIntent
 * =========================================================================
 * POST /bookings/:id/payment-intent used to mint a brand-new rental
 * PaymentIntent on every call. A renter who authorized once and then tapped
 * Pay again (e.g. confirm raced the webhook) ended up with the first
 * authorization orphaned on their card for ~7 days.
 *
 * Runs against Stripe TEST mode — skipped when api.stripe.com is unreachable.
 */

import test, { before, beforeEach, after, describe } from 'node:test'
import assert from 'node:assert/strict'
import supertest from 'supertest'
import {
  truncateAllTables,
  createTestUser,
  createTestListing,
  futureDates,
  getTestPrisma,
  disconnectTestPrisma,
  getApp,
  checkStripeConnectivity,
  confirmTestPaymentIntent,
} from './setup'
import { BookingStatus, PaymentStatus, Prisma } from '@prisma/client'
import { capturePaymentIntent } from '../services/paymentService'

let stripeAvailable = false
let owner: { id: string; email: string; token: string }
let renter: { id: string; email: string; token: string }
let listingId: string

function stripeClient() {
  const Stripe = require('stripe')
  return new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2025-04-30.basil' })
}

before(async () => {
  stripeAvailable = await checkStripeConnectivity()
})

beforeEach(async () => {
  await truncateAllTables()
  owner = await createTestUser({ firstName: 'Owner' })
  renter = await createTestUser({ firstName: 'Renter' })
  listingId = (await createTestListing(owner.id, { dailyPrice: 20, itemValue: 200 })).id
})

after(async () => {
  await disconnectTestPrisma()
})

async function createAcceptedBooking() {
  const { startDate, endDate } = futureDates(2, 2) // inside the 72 h pay window for a booking without a deposit (P2-4)
  return getTestPrisma().booking.create({
    data: {
      listingId,
      renterId: renter.id,
      ownerId: owner.id,
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      totalPrice: new Prisma.Decimal(40),
      depositAmount: new Prisma.Decimal(0),
      commissionAmount: new Prisma.Decimal(6),
      ownerPayout: new Prisma.Decimal(34),
      insuranceFee: new Prisma.Decimal(0),
      hstAmount: new Prisma.Decimal(5.2),
      status: BookingStatus.ACCEPTED,
    },
  })
}

function pay(bookingId: string) {
  return supertest(getApp())
    .post(`/bookings/${bookingId}/payment-intent`)
    .set('Authorization', `Bearer ${renter.token}`)
}

describe('POST /bookings/:id/payment-intent — retries', () => {
  test('a second Pay before the renter confirms reuses the same PaymentIntent', async (t) => {
    if (!stripeAvailable) return t.skip('Stripe test API unreachable')
    const booking = await createAcceptedBooking()

    const first = await pay(booking.id)
    assert.equal(first.status, 200, JSON.stringify(first.body))
    const second = await pay(booking.id)
    assert.equal(second.status, 200, JSON.stringify(second.body))

    assert.equal(second.body.stripePaymentIntentId, first.body.stripePaymentIntentId)
    assert.equal(second.body.paymentClientSecret, first.body.paymentClientSecret)
    assert.equal(second.body.version, first.body.version, 'reuse does not touch the booking row')
    assert.deepEqual(Object.keys(second.body).sort(), Object.keys(first.body).sort(), 'same response shape')

    const events = await getTestPrisma().bookingEvent.findMany({ where: { bookingId: booking.id, type: 'PAYMENT_INTENT_CREATED' } })
    assert.equal(events.filter((e: any) => (e.metadata as any)?.reused === true).length, 1)
  })

  test('a previous PaymentIntent whose amount no longer matches is canceled before a new one is created', async (t) => {
    if (!stripeAvailable) return t.skip('Stripe test API unreachable')
    const booking = await createAcceptedBooking()

    const first = await pay(booking.id)
    assert.equal(first.status, 200, JSON.stringify(first.body))
    const oldPiId = first.body.stripePaymentIntentId

    await getTestPrisma().booking.update({ where: { id: booking.id }, data: { totalPrice: new Prisma.Decimal(60) } })

    const second = await pay(booking.id)
    assert.equal(second.status, 200, JSON.stringify(second.body))
    assert.notEqual(second.body.stripePaymentIntentId, oldPiId)
    assert.deepEqual(Object.keys(second.body).sort(), Object.keys(first.body).sort(), 'same response shape')

    const old = await stripeClient().paymentIntents.retrieve(oldPiId)
    assert.equal(old.status, 'canceled')
    const fresh = await stripeClient().paymentIntents.retrieve(second.body.stripePaymentIntentId)
    // The fixture's $5.20 HST predates D-2 and is dropped at Pay.
    assert.equal(fresh.amount, 6000)
  })

  test('an already-authorized PaymentIntent is released (not left held) when the renter pays again', async (t) => {
    if (!stripeAvailable) return t.skip('Stripe test API unreachable')
    const booking = await createAcceptedBooking()

    const first = await pay(booking.id)
    assert.equal(first.status, 200, JSON.stringify(first.body))
    const oldPiId = first.body.stripePaymentIntentId
    await confirmTestPaymentIntent(oldPiId)
    assert.equal((await stripeClient().paymentIntents.retrieve(oldPiId)).status, 'requires_capture')

    const second = await pay(booking.id)
    assert.equal(second.status, 200, JSON.stringify(second.body))
    assert.notEqual(second.body.stripePaymentIntentId, oldPiId)

    const old = await stripeClient().paymentIntents.retrieve(oldPiId)
    assert.equal(old.status, 'canceled', 'the first authorization must not stay held on the card')

    const row = await getTestPrisma().booking.findUniqueOrThrow({ where: { id: booking.id } })
    assert.equal(row.stripePaymentIntentId, second.body.stripePaymentIntentId)
    assert.equal(row.paymentStatus, PaymentStatus.PENDING_AUTH)
    assert.equal(row.refundedAt, null)
  })
})

function confirmPayment(bookingId: string) {
  return supertest(getApp())
    .patch(`/bookings/${bookingId}/confirm`)
    .set('Authorization', `Bearer ${renter.token}`)
}

// No webhook reaches the test server, so every confirm here comes "before the
// webhook", as it does in the app when Stripe's event is slow.
describe('PATCH /bookings/:id/confirm — before the webhook', () => {
  test('an authorized rent confirms at once, checked with Stripe', async (t) => {
    if (!stripeAvailable) return t.skip('Stripe test API unreachable')
    const booking = await createAcceptedBooking()
    const intent = await pay(booking.id)
    await confirmTestPaymentIntent(intent.body.stripePaymentIntentId)

    const res = await confirmPayment(booking.id)
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.equal(res.body.status, BookingStatus.CONFIRMED)
    assert.equal(res.body.paymentStatus, PaymentStatus.AUTHORIZED)
  })

  test('a rent Stripe has not authorized is still refused', async (t) => {
    if (!stripeAvailable) return t.skip('Stripe test API unreachable')
    const booking = await createAcceptedBooking()
    await pay(booking.id)

    const res = await confirmPayment(booking.id)
    assert.equal(res.status, 409)
    assert.match(JSON.stringify(res.body), /not ready yet/)
    const row = await getTestPrisma().booking.findUniqueOrThrow({ where: { id: booking.id } })
    assert.equal(row.status, BookingStatus.ACCEPTED)
    assert.equal(row.paymentStatus, PaymentStatus.PENDING_AUTH)
  })
})

// D-2: a booking requested before HST was dropped, but not yet paid, isn't charged it.
describe('older unpaid bookings carrying HST', () => {
  test('Pay charges the rent only and zeroes the snapshot', async (t) => {
    if (!stripeAvailable) return t.skip('Stripe test API unreachable')
    const booking = await createAcceptedBooking() // hstAmount 5.20
    const res = await pay(booking.id)
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.ok(!('hstAmount' in res.body), 'no tax field in a booking response')
    assert.equal(res.body.chargedTotal, 40, 'the Total is the rent only')
    assert.equal((await stripeClient().paymentIntents.retrieve(res.body.stripePaymentIntentId)).amount, 4000)
    assert.equal(Number((await getTestPrisma().booking.findUniqueOrThrow({ where: { id: booking.id } })).hstAmount), 0)
  })

  test('a hold already authorized with HST: Confirm zeroes it and pickup captures the rent only', async (t) => {
    if (!stripeAvailable) return t.skip('Stripe test API unreachable')
    const booking = await createAcceptedBooking()
    const intent = await stripeClient().paymentIntents.create({
      amount: 4520,
      currency: process.env.STRIPE_CURRENCY ?? 'cad',
      payment_method_types: ['card'],
      capture_method: 'manual',
      metadata: { bookingId: booking.id },
    })
    await confirmTestPaymentIntent(intent.id)
    await getTestPrisma().booking.update({ where: { id: booking.id }, data: { stripePaymentIntentId: intent.id, paymentStatus: PaymentStatus.AUTHORIZED } })

    const res = await supertest(getApp()).patch(`/bookings/${booking.id}/confirm`).set('Authorization', `Bearer ${renter.token}`)
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.equal(res.body.status, BookingStatus.CONFIRMED)
    assert.ok(!('hstAmount' in res.body))
    const row = await getTestPrisma().booking.findUniqueOrThrow({ where: { id: booking.id } })
    assert.equal(Number(row.hstAmount), 0)

    const captured = await capturePaymentIntent(row)
    assert.equal(captured.amount_received, 4000, 'the $5.20 is released, not captured')
  })

  test('a PENDING booking shows no tax field', async () => {
    const booking = await createAcceptedBooking()
    await getTestPrisma().booking.update({ where: { id: booking.id }, data: { status: BookingStatus.PENDING } })
    const res = await supertest(getApp()).get(`/bookings/${booking.id}`).set('Authorization', `Bearer ${renter.token}`)
    assert.equal(res.status, 200)
    assert.ok(!('hstAmount' in res.body))
    assert.equal(res.body.chargedTotal, 40, 'not charged yet, so the HST is not in the Total')
  })

  test('a booking already confirmed with HST keeps it on record, but no response shows it', async () => {
    const booking = await createAcceptedBooking()
    await getTestPrisma().booking.update({ where: { id: booking.id }, data: { status: BookingStatus.CONFIRMED } })
    const res = await supertest(getApp()).get(`/bookings/${booking.id}`).set('Authorization', `Bearer ${renter.token}`)
    assert.equal(res.status, 200)
    assert.ok(!('hstAmount' in res.body))
    const row = await getTestPrisma().booking.findUniqueOrThrow({ where: { id: booking.id } })
    assert.equal(Number(row.hstAmount), 5.2, 'what was charged stays on the booking record')
  })

  test("a booking charged with HST shows what was charged as its Total, with no tax field", async () => {
    const booking = await createAcceptedBooking()
    await getTestPrisma().booking.update({
      where: { id: booking.id },
      data: { status: BookingStatus.COMPLETED, paymentStatus: PaymentStatus.CAPTURED },
    })
    const res = await supertest(getApp()).get(`/bookings/${booking.id}`).set('Authorization', `Bearer ${renter.token}`)
    assert.equal(res.status, 200)
    assert.ok(!('hstAmount' in res.body))
    assert.equal(res.body.totalPrice, 40)
    assert.equal(res.body.chargedTotal, 45.2, 'the $40 rent + the $5.20 HST that was charged')
  })
})
