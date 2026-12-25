import { PaymentStatus, Prisma, VerificationStatus } from '@prisma/client'
import { reviewerDemoEmails } from '../config/reviewerAccounts'
import prisma from '../utils/prisma'

// Counts only, never a name, email or id: the snapshot is written to the logs,
// where the owner's live dashboard reads the newest one (Postgres has no public
// URL, and this way there is no new endpoint to protect).
export const METRICS_LOG_PREFIX = 'zoink_metrics '

const HISTORY_DAYS = 90
const WEEK_MS = 7 * 24 * 60 * 60 * 1000
// Rent the renter has really been charged for.
const PAID: PaymentStatus[] = [PaymentStatus.CAPTURED, PaymentStatus.PAYOUT_PENDING, PaymentStatus.PAID_OUT]

type DayRow = { day: string; users: number; listings: number; messages: number; bookings: number }

/** What is on Zoink right now, leaving out the seeded App Review accounts and
 *  everything they own. Deleted accounts and listings don't count either. */
export async function collectMetrics(now = new Date()) {
  const demo = reviewerDemoEmails()
  const weekAgo = new Date(now.getTime() - WEEK_MS)

  const user: Prisma.UserWhereInput = { deletedAt: null, email: { notIn: demo } }
  const verified: Prisma.UserWhereInput = { ...user, verificationStatus: VerificationStatus.VERIFIED }
  const listing: Prisma.ListingWhereInput = { deletedAt: null, owner: { email: { notIn: demo } } }
  const notDemo = { renter: { email: { notIn: demo } }, owner: { email: { notIn: demo } } }
  const paid: Prisma.BookingWhereInput = { ...notDemo, paymentStatus: { in: PAID } }

  const [
    users, verifiedUsers, newUsers7d, lenders, bySchool,
    listings, availableListings, newListings7d,
    conversations, messages,
    byStatus, paidTotals, days,
  ] = await Promise.all([
    prisma.user.count({ where: user }),
    prisma.user.count({ where: verified }),
    prisma.user.count({ where: { ...user, createdAt: { gte: weekAgo } } }),
    prisma.user.count({ where: { ...user, listings: { some: { deletedAt: null } } } }),
    prisma.user.groupBy({ by: ['university'], where: verified, _count: { _all: true } }),
    prisma.listing.count({ where: listing }),
    prisma.listing.count({ where: { ...listing, isAvailable: true } }),
    prisma.listing.count({ where: { ...listing, createdAt: { gte: weekAgo } } }),
    prisma.conversation.count({ where: notDemo }),
    prisma.message.count({ where: { conversation: notDemo } }),
    prisma.booking.groupBy({ by: ['status'], where: notDemo, _count: { _all: true } }),
    prisma.booking.aggregate({
      where: paid,
      _count: { _all: true },
      _sum: { totalPrice: true, commissionAmount: true, renterFeeCents: true },
    }),
    dailyCounts(demo, now),
  ])

  return {
    v: 1,
    at: now.toISOString(),
    users: { total: users, verified: verifiedUsers, new7d: newUsers7d, lenders },
    schools: Object.fromEntries(bySchool.map((row) => [row.university ?? 'OTHER', row._count._all])),
    listings: { total: listings, available: availableListings, new7d: newListings7d },
    chats: { conversations, messages },
    bookings: {
      byStatus: Object.fromEntries(byStatus.map((row) => [row.status, row._count._all])),
      paid: paidTotals._count._all,
      // Before any refund.
      rentCents: toCents(paidTotals._sum.totalPrice),
      feeCents: toCents(paidTotals._sum.commissionAmount) + (paidTotals._sum.renterFeeCents ?? 0),
    },
    // Toronto days with something on them; the quiet ones are left out.
    days,
  }
}

function toCents(amount: Prisma.Decimal | null) {
  return amount ? Math.round(amount.toNumber() * 100) : 0
}

function dailyCounts(demo: string[], now: Date): Promise<DayRow[]> {
  const since = new Date(now.getTime() - HISTORY_DAYS * 24 * 60 * 60 * 1000)
  const emails = Prisma.join(demo)
  return prisma.$queryRaw<DayRow[]>`
    WITH demo AS (SELECT id FROM users WHERE email IN (${emails})),
    created AS (
      SELECT "createdAt" AS at, 'user' AS kind FROM users
        WHERE "deletedAt" IS NULL AND id NOT IN (SELECT id FROM demo)
      UNION ALL
      SELECT "createdAt", 'listing' FROM listings
        WHERE "deletedAt" IS NULL AND "ownerId" NOT IN (SELECT id FROM demo)
      UNION ALL
      SELECT m."createdAt", 'message' FROM messages m
        JOIN conversations c ON c.id = m."conversationId"
        WHERE c."renterId" NOT IN (SELECT id FROM demo) AND c."ownerId" NOT IN (SELECT id FROM demo)
      UNION ALL
      SELECT "createdAt", 'booking' FROM bookings
        WHERE "renterId" NOT IN (SELECT id FROM demo) AND "ownerId" NOT IN (SELECT id FROM demo)
    )
    SELECT to_char(at AT TIME ZONE 'UTC' AT TIME ZONE 'America/Toronto', 'YYYY-MM-DD') AS day,
      (count(*) FILTER (WHERE kind = 'user'))::int AS users,
      (count(*) FILTER (WHERE kind = 'listing'))::int AS listings,
      (count(*) FILTER (WHERE kind = 'message'))::int AS messages,
      (count(*) FILTER (WHERE kind = 'booking'))::int AS bookings
    FROM created
    WHERE at >= ${since.toISOString()}::timestamp
    GROUP BY 1
    ORDER BY 1`
}

/** One line per snapshot, so the log keeps it as one entry. */
export async function logMetricsSnapshot() {
  console.log(METRICS_LOG_PREFIX + JSON.stringify(await collectMetrics()))
}
