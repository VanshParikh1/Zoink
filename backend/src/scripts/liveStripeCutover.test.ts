import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { BookingStatus, DepositStatus, PaymentStatus } from '@prisma/client'
import { CUTOVER_REASON, planBookingChange, runCutover } from './liveStripeCutover'

const NOW = new Date('2026-12-10T12:00:00Z')

describe('planBookingChange', () => {
  it('cancels an in-flight paid booking, voids the payment and releases the deposit', () => {
    const change = planBookingChange(
      { id: 'b1', status: BookingStatus.PICKUP_PENDING, paymentStatus: PaymentStatus.AUTHORIZED, depositStatus: DepositStatus.AUTHORIZED, payoutSentAt: null },
      NOW,
    )
    assert.deepEqual(change?.data, { status: BookingStatus.CANCELLED, paymentStatus: PaymentStatus.REFUNDED, depositStatus: DepositStatus.RELEASED })
    assert.deepEqual(change?.previous, { status: 'PICKUP_PENDING', paymentStatus: 'AUTHORIZED', depositStatus: 'AUTHORIZED' })
  })

  it('closes a completed booking awaiting payout without sending anything', () => {
    const change = planBookingChange(
      { id: 'b2', status: BookingStatus.COMPLETED, paymentStatus: PaymentStatus.PAYOUT_PENDING, depositStatus: null, payoutSentAt: null },
      NOW,
    )
    assert.deepEqual(change?.data, { payoutSentAt: NOW })
  })

  it('leaves a settled booking alone', () => {
    assert.equal(
      planBookingChange({ id: 'b3', status: BookingStatus.COMPLETED, paymentStatus: PaymentStatus.PAID_OUT, depositStatus: DepositStatus.RELEASED, payoutSentAt: NOW }, NOW),
      null,
    )
  })
})

function fakeDb(users: any[], bookings: any[]) {
  const writes: any[] = []
  return {
    writes,
    db: {
      user: {
        findMany: async () => users,
        update: async (args: any) => writes.push({ user: args }),
      },
      booking: {
        findMany: async () => bookings,
        update: (args: any) => ({ booking: args }),
      },
      bookingEvent: { create: (args: any) => ({ event: args }) },
      $transaction: async (ops: any[]) => writes.push(...ops),
    } as any,
  }
}

const inTest = (ids: string[]) => async (id: string) => ids.includes(id)

describe('runCutover', () => {
  const users = [
    { id: 'u1', email: 'a@x', stripeCustomerId: 'cus_test', stripeAccountId: 'acct_test' },
    { id: 'u2', email: 'b@x', stripeCustomerId: 'cus_live', stripeAccountId: null },
  ]
  const bookings = [
    { id: 'b1', status: BookingStatus.CONFIRMED, paymentStatus: PaymentStatus.AUTHORIZED, depositStatus: null, payoutSentAt: null, stripePaymentIntentId: 'pi_test', stripeDepositPaymentIntentId: null },
    { id: 'b2', status: BookingStatus.CONFIRMED, paymentStatus: PaymentStatus.AUTHORIZED, depositStatus: null, payoutSentAt: null, stripePaymentIntentId: 'pi_live', stripeDepositPaymentIntentId: null },
    { id: 'b3', status: BookingStatus.ACTIVE, paymentStatus: PaymentStatus.CAPTURED, depositStatus: null, payoutSentAt: null, stripePaymentIntentId: 'pi_mock_1', stripeDepositPaymentIntentId: null },
  ]
  const deps = {
    customerExistsInTest: inTest(['cus_test']),
    accountExistsInTest: inTest(['acct_test']),
    paymentIntentExistsInTest: inTest(['pi_test']),
    now: NOW,
    log: () => {},
  }

  it('dry run reports but writes nothing', async () => {
    const { db, writes } = fakeDb(users, bookings)
    const summary = await runCutover({ db, apply: false, ...deps })
    assert.deepEqual(summary, { customersCleared: 1, accountsCleared: 1, liveIdsKept: 1, bookingsChanged: 2, bookingsSkippedLive: 1 })
    assert.equal(writes.length, 0)
  })

  it('apply clears only test ids and leaves live bookings alone', async () => {
    const { db, writes } = fakeDb(users, bookings)
    await runCutover({ db, apply: true, ...deps })
    const userWrites = writes.filter((w) => w.user).map((w) => w.user)
    assert.deepEqual(userWrites, [{ where: { id: 'u1' }, data: { stripeCustomerId: null, stripeAccountId: null } }])
    const bookingIds = writes.filter((w) => w.booking).map((w) => w.booking.where.id)
    assert.deepEqual(bookingIds, ['b1', 'b3'])
    const events = writes.filter((w) => w.event).map((w) => w.event.data.metadata.reason)
    assert.deepEqual(events, [CUTOVER_REASON, CUTOVER_REASON])
  })
})
