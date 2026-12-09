/**
 * One-time cleanup for switching production from Stripe test mode to live mode.
 *
 * Every Stripe id the database stored before go-live (users' saved customers and
 * connected payout accounts, bookings' PaymentIntents) belongs to the TEST
 * account. With live keys those ids don't exist: the first live payment by a
 * user with a test customer id fails ("No such customer"), and an owner with a
 * test connected account can never be paid out. In-flight test bookings would
 * also keep the payout/deposit/no-show jobs calling Stripe for ids that are gone.
 *
 * What it does (dry run unless --apply):
 *   - Users: clears stripeCustomerId / stripeAccountId that EXIST IN TEST MODE.
 *     The app recreates a live customer at the next payment, and the owner is
 *     asked to set up payouts again (live Connect onboarding).
 *   - Bookings with a test-mode PaymentIntent that are still in flight:
 *       CONFIRMED / PICKUP_PENDING / ACTIVE / RETURN_PENDING  -> CANCELLED
 *       paymentStatus PENDING_AUTH / AUTHORIZED / CAPTURE_PENDING / REFUND_PENDING -> REFUNDED
 *       paymentStatus PAYOUT_PENDING (no payout sent yet)     -> payoutSentAt = now (closed, nothing sent)
 *       depositStatus AUTHORIZED                              -> RELEASED
 *     Each one gets a STATUS_CHANGE booking event (reason LIVE_STRIPE_CUTOVER)
 *     that records the previous values. Nobody is notified: this is test money.
 *   - PENDING / ACCEPTED bookings with no PaymentIntent are left alone; they pay
 *     with live keys later like any new booking.
 *
 * Every id is checked against Stripe TEST mode first, using a separate test key,
 * so a re-run after launch never touches live customers, accounts or bookings.
 *
 * Usage (from backend/, BEFORE or right after swapping Railway to live keys):
 *   CUTOVER_TEST_SECRET_KEY='sk_test_…' DATABASE_URL='<Railway public URL>' \
 *     npx ts-node src/scripts/liveStripeCutover.ts --confirm-remote            # dry run
 *   … same … --confirm-remote --apply                                         # writes
 */
import dotenv from 'dotenv'
dotenv.config()

import { BookingEventType, BookingStatus, DepositStatus, PaymentStatus, Prisma } from '@prisma/client'

export const CUTOVER_REASON = 'LIVE_STRIPE_CUTOVER'

const ACTIVE_STATUSES: BookingStatus[] = [
  BookingStatus.CONFIRMED,
  BookingStatus.PICKUP_PENDING,
  BookingStatus.ACTIVE,
  BookingStatus.RETURN_PENDING,
]
const VOIDABLE_PAYMENT: PaymentStatus[] = [
  PaymentStatus.PENDING_AUTH,
  PaymentStatus.AUTHORIZED,
  PaymentStatus.CAPTURE_PENDING,
  PaymentStatus.REFUND_PENDING,
]

export interface CutoverBooking {
  id: string
  status: BookingStatus
  paymentStatus: PaymentStatus | null
  depositStatus: DepositStatus | null
  payoutSentAt: Date | null
}

export interface BookingChange {
  data: Prisma.BookingUpdateInput
  previous: Record<string, unknown>
}

/** What to change on one booking whose PaymentIntent is test-mode; null if it's already settled. */
export function planBookingChange(b: CutoverBooking, now: Date): BookingChange | null {
  const data: Prisma.BookingUpdateInput = {}
  const previous: Record<string, unknown> = {}

  if (ACTIVE_STATUSES.includes(b.status)) {
    data.status = BookingStatus.CANCELLED
    previous.status = b.status
  }
  if (b.paymentStatus && VOIDABLE_PAYMENT.includes(b.paymentStatus)) {
    data.paymentStatus = PaymentStatus.REFUNDED
    previous.paymentStatus = b.paymentStatus
  } else if (b.paymentStatus === PaymentStatus.PAYOUT_PENDING && !b.payoutSentAt) {
    // Same marker the payout job uses for "dealt with, nothing to send".
    data.payoutSentAt = now
    previous.payoutSentAt = null
  }
  if (b.depositStatus === DepositStatus.AUTHORIZED) {
    data.depositStatus = DepositStatus.RELEASED
    previous.depositStatus = b.depositStatus
  }
  return Object.keys(previous).length ? { data, previous } : null
}

type Exists = (id: string) => Promise<boolean>

function isMissing(error: unknown) {
  const e = error as { code?: string; statusCode?: number; raw?: { code?: string } }
  // account_invalid: Stripe's answer for an account id the key can't see (e.g. a live one).
  const code = e?.code ?? e?.raw?.code
  return code === 'resource_missing' || code === 'account_invalid' || e?.statusCode === 404
}

function existsWith(fetch: (id: string) => Promise<unknown>): Exists {
  const cache = new Map<string, boolean>()
  return async (id) => {
    if (cache.has(id)) return cache.get(id)!
    let found: boolean
    try {
      await fetch(id)
      found = true
    } catch (error) {
      // Any error other than "no such object" (auth, network) aborts the run:
      // guessing here could wipe a live id.
      if (!isMissing(error)) throw error
      found = false
    }
    cache.set(id, found)
    return found
  }
}

function isLocalDatabase(url: string) {
  try {
    const host = new URL(url).hostname
    return host === 'localhost' || host === '127.0.0.1' || host === '::1'
  } catch {
    return false
  }
}

export async function runCutover(opts: {
  db: typeof import('../utils/prisma').default
  customerExistsInTest: Exists
  accountExistsInTest: Exists
  paymentIntentExistsInTest: Exists
  apply: boolean
  now?: Date
  log?: (line: string) => void
}) {
  const { db, apply } = opts
  const now = opts.now ?? new Date()
  const log = opts.log ?? console.log
  const summary = { customersCleared: 0, accountsCleared: 0, liveIdsKept: 0, bookingsChanged: 0, bookingsSkippedLive: 0 }

  // ── Users ────────────────────────────────────────────────────────────────
  const users = await db.user.findMany({
    where: { OR: [{ stripeCustomerId: { not: null } }, { stripeAccountId: { not: null } }] },
    select: { id: true, email: true, stripeCustomerId: true, stripeAccountId: true },
  })
  for (const u of users) {
    const data: Prisma.UserUpdateInput = {}
    if (u.stripeCustomerId) {
      if (await opts.customerExistsInTest(u.stripeCustomerId)) data.stripeCustomerId = null
      else summary.liveIdsKept += 1
    }
    if (u.stripeAccountId) {
      if (await opts.accountExistsInTest(u.stripeAccountId)) data.stripeAccountId = null
      else summary.liveIdsKept += 1
    }
    if (!Object.keys(data).length) continue
    if ('stripeCustomerId' in data) summary.customersCleared += 1
    if ('stripeAccountId' in data) summary.accountsCleared += 1
    log(`user ${u.email}: clear ${Object.keys(data).join(', ')}`)
    if (apply) await db.user.update({ where: { id: u.id }, data })
  }

  // ── Bookings ─────────────────────────────────────────────────────────────
  const bookings = await db.booking.findMany({
    where: {
      OR: [{ stripePaymentIntentId: { not: null } }, { stripeDepositPaymentIntentId: { not: null } }],
      AND: [
        {
          OR: [
            { status: { in: ACTIVE_STATUSES } },
            { paymentStatus: { in: [...VOIDABLE_PAYMENT, PaymentStatus.PAYOUT_PENDING] } },
            { depositStatus: DepositStatus.AUTHORIZED },
          ],
        },
      ],
    },
    select: {
      id: true,
      status: true,
      paymentStatus: true,
      depositStatus: true,
      payoutSentAt: true,
      stripePaymentIntentId: true,
      stripeDepositPaymentIntentId: true,
    },
  })
  for (const b of bookings) {
    const intents = [b.stripePaymentIntentId, b.stripeDepositPaymentIntentId].filter((id): id is string => Boolean(id))
    let isTest = false
    for (const id of intents) {
      // pi_mock_ rows were never real Stripe objects; treat them as test data.
      if (id.startsWith('pi_mock_') || (await opts.paymentIntentExistsInTest(id))) isTest = true
    }
    if (!isTest) {
      summary.bookingsSkippedLive += 1
      continue
    }
    const change = planBookingChange(b, now)
    if (!change) continue
    summary.bookingsChanged += 1
    log(`booking ${b.id}: ${JSON.stringify(change.previous)} -> ${JSON.stringify(change.data)}`)
    if (!apply) continue
    await db.$transaction([
      db.booking.update({ where: { id: b.id }, data: { ...change.data, version: { increment: 1 } } }),
      db.bookingEvent.create({
        data: {
          bookingId: b.id,
          type: BookingEventType.STATUS_CHANGE,
          metadata: { reason: CUTOVER_REASON, previous: change.previous } as Prisma.InputJsonValue,
        },
      }),
    ])
  }

  log(`${apply ? 'APPLIED' : 'DRY RUN (nothing written; add --apply)'}: ${JSON.stringify(summary)}`)
  return summary
}

async function main() {
  const testKey = process.env.CUTOVER_TEST_SECRET_KEY ?? ''
  if (!testKey.startsWith('sk_test_') && !testKey.startsWith('rk_test_')) {
    console.error('Set CUTOVER_TEST_SECRET_KEY to the Stripe TEST secret key (sk_test_… or rk_test_…). It is used only to recognise test-mode ids.')
    process.exit(1)
  }
  const dbUrl = process.env.DATABASE_URL ?? ''
  if (!isLocalDatabase(dbUrl) && !process.argv.includes('--confirm-remote')) {
    console.error(`Refusing to touch a non-local database (${dbUrl ? new URL(dbUrl).hostname : 'DATABASE_URL unset'}) without --confirm-remote.`)
    process.exit(1)
  }
  const Stripe = require('stripe')
  const { STRIPE_CLIENT_OPTIONS } = await import('../services/paymentService')
  const stripe = new Stripe(testKey, STRIPE_CLIENT_OPTIONS)
  const db = (await import('../utils/prisma')).default
  try {
    await runCutover({
      db,
      apply: process.argv.includes('--apply'),
      customerExistsInTest: existsWith((id) => stripe.customers.retrieve(id)),
      accountExistsInTest: existsWith((id) => stripe.accounts.retrieve(id)),
      paymentIntentExistsInTest: existsWith((id) => stripe.paymentIntents.retrieve(id)),
    })
  } finally {
    await db.$disconnect()
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('liveStripeCutover failed:', error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
