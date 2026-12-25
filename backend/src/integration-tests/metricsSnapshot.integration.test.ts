/**
 * Integration Tests — metrics snapshot (the owner's live dashboard)
 * ==================================================================
 * The log line holds counts only, leaves out the App Review accounts and
 * whatever they own, and files each row under its Toronto day.
 */

import test, { after, beforeEach, describe } from 'node:test'
import assert from 'node:assert/strict'
import { BookingStatus, PaymentStatus, Prisma, University, VerificationStatus } from '@prisma/client'
import { createTestListing, createTestUser, disconnectTestPrisma, getTestPrisma, truncateAllTables } from './setup'
import { DEFAULT_REVIEWER_EMAIL, OWNER_EMAIL } from '../config/reviewerAccounts'
import { collectMetrics, logMetricsSnapshot, METRICS_LOG_PREFIX } from '../services/metricsSnapshot'

const prisma = getTestPrisma()
const NOW = new Date('2026-12-20T18:00:00Z')

beforeEach(async () => {
  await truncateAllTables()
})

after(async () => {
  await disconnectTestPrisma()
})

function book(listingId: string, ownerId: string, renterId: string, data: Partial<Prisma.BookingUncheckedCreateInput>) {
  return prisma.booking.create({
    data: {
      listingId, ownerId, renterId,
      startDate: NOW, endDate: NOW, createdAt: NOW,
      totalPrice: new Prisma.Decimal(40),
      commissionAmount: new Prisma.Decimal(6),
      renterFeeCents: 300,
      ...data,
    },
  })
}

describe('collectMetrics', () => {
  test('an empty database gives zeros', async () => {
    const m = await collectMetrics(NOW)
    assert.deepEqual(m.users, { total: 0, verified: 0, new7d: 0, lenders: 0 })
    assert.deepEqual(m.bookings, { byStatus: {}, paid: 0, rentCents: 0, feeCents: 0 })
    assert.deepEqual(m.days, [])
  })

  test('counts real activity and leaves out demo and deleted rows', async () => {
    const owner = await createTestUser()
    const renter = await createTestUser()
    const pending = await createTestUser()
    const gone = await createTestUser()
    const demoOwner = await createTestUser({ email: OWNER_EMAIL })
    const demoRenter = await createTestUser({ email: DEFAULT_REVIEWER_EMAIL })

    // 03:30 UTC on the 10th is still the 9th in Toronto.
    await prisma.user.updateMany({ data: { createdAt: new Date('2026-12-10T03:30:00Z'), university: University.UOFT } })
    await prisma.user.update({ where: { id: renter.id }, data: { createdAt: NOW, university: University.TMU } })
    await prisma.user.update({ where: { id: pending.id }, data: { createdAt: NOW, verificationStatus: VerificationStatus.PENDING } })
    await prisma.user.update({ where: { id: gone.id }, data: { deletedAt: NOW } })

    const live = await createTestListing(owner.id)
    const paused = await createTestListing(owner.id, { isAvailable: false })
    const removed = await createTestListing(owner.id)
    const demoListing = await createTestListing(demoOwner.id)
    await prisma.listing.updateMany({ data: { createdAt: NOW } })
    await prisma.listing.update({ where: { id: paused.id }, data: { createdAt: new Date('2026-12-01T17:00:00Z') } })
    await prisma.listing.update({ where: { id: removed.id }, data: { deletedAt: NOW } })

    const chat = await prisma.conversation.create({ data: { listingId: live.id, ownerId: owner.id, renterId: renter.id } })
    const demoChat = await prisma.conversation.create({ data: { listingId: demoListing.id, ownerId: demoOwner.id, renterId: demoRenter.id } })
    for (const [conversationId, senderId] of [[chat.id, renter.id], [chat.id, owner.id], [demoChat.id, demoRenter.id]]) {
      await prisma.message.create({ data: { conversationId, senderId, body: 'hi', createdAt: NOW } })
    }

    await book(live.id, owner.id, renter.id, { status: BookingStatus.COMPLETED, paymentStatus: PaymentStatus.PAID_OUT })
    await book(live.id, owner.id, renter.id, { status: BookingStatus.PENDING })
    await book(demoListing.id, demoOwner.id, demoRenter.id, { status: BookingStatus.COMPLETED, paymentStatus: PaymentStatus.PAID_OUT })

    const m = await collectMetrics(NOW)
    assert.deepEqual(m.users, { total: 3, verified: 2, new7d: 2, lenders: 1 })
    assert.deepEqual(m.schools, { UOFT: 1, TMU: 1 })
    assert.deepEqual(m.listings, { total: 2, available: 1, new7d: 1 })
    assert.deepEqual(m.chats, { conversations: 1, messages: 2 })
    assert.deepEqual(m.bookings, { byStatus: { COMPLETED: 1, PENDING: 1 }, paid: 1, rentCents: 4000, feeCents: 900 })
    assert.deepEqual(m.days, [
      { day: '2026-12-01', users: 0, listings: 1, messages: 0, bookings: 0 },
      { day: '2026-12-09', users: 1, listings: 0, messages: 0, bookings: 0 },
      { day: '2026-12-20', users: 2, listings: 1, messages: 2, bookings: 2 },
    ])
  })

  test('the log line is one line of parseable JSON with nothing personal in it', async (t) => {
    const user = await createTestUser({ firstName: 'Priya' })
    await createTestListing(user.id, { title: 'Snowboard' })
    const log = t.mock.method(console, 'log', () => {})
    await logMetricsSnapshot()
    const line = String(log.mock.calls[0].arguments[0])
    log.mock.restore()

    assert.ok(line.startsWith(METRICS_LOG_PREFIX))
    assert.ok(!line.includes('\n'))
    assert.equal(JSON.parse(line.slice(METRICS_LOG_PREFIX.length)).users.total, 1)
    for (const secret of [user.id, user.email, 'Priya', 'Snowboard']) assert.ok(!line.includes(secret))
  })
})
