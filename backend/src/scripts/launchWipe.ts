/**
 * Launch-day wipe: empties every app table in production except the schema's
 * migration history and ONE kept admin account, so the public launch starts with
 * no test users, listings, bookings, chats or Stripe test-mode ids.
 *
 * Kept: `_prisma_migrations`, and the users row whose email is --keep (default
 * vansh.parikh@mail.utoronto.ca). That row keeps its password, verification and
 * Terms acceptance; it is made ADMIN and loses its test-mode stripeCustomerId /
 * stripeAccountId (set up payouts again in live mode). Its listings, bookings,
 * reviews and reputation go with everything else. If the account doesn't exist,
 * every user is deleted: register it in the app, then `npm run admin:grant`.
 *
 * Irreversible: back up the database first (Railway › Postgres › Backups).
 *
 * Usage (from backend/, with the Railway public database URL):
 *   DATABASE_URL='<Railway public URL>' npx ts-node src/scripts/launchWipe.ts --confirm-remote          # dry run: counts only
 *   DATABASE_URL='<…>' WIPE_CONFIRM=wipe-production npx ts-node src/scripts/launchWipe.ts --confirm-remote --apply
 *   Optional: --keep=<email>
 */
import dotenv from 'dotenv'
dotenv.config()

import { Prisma, Role } from '@prisma/client'

export const DEFAULT_KEEP_EMAIL = 'vansh.parikh@mail.utoronto.ca'
export const KEPT_TABLES = ['_prisma_migrations', 'users']
export const CONFIRM_PHRASE = 'wipe-production'

type Db = typeof import('../utils/prisma').default

export function parseKeepArg(argv: string[]) {
  const arg = argv.find((a) => a.startsWith('--keep='))
  const email = (arg ? arg.slice('--keep='.length) : DEFAULT_KEEP_EMAIL).trim().toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error(`--keep must be an email address, got "${email}"`)
  return email
}

/** Public tables the wipe empties: everything but the migration history and users. */
export function tablesToTruncate(all: string[]) {
  return all.filter((t) => !KEPT_TABLES.includes(t)).sort()
}

export async function runLaunchWipe(opts: { db: Db; keepEmail: string; apply: boolean; log?: (line: string) => void }) {
  const { db, keepEmail, apply } = opts
  const log = opts.log ?? console.log

  const rows = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`
  const tables = tablesToTruncate(rows.map((r) => r.tablename))

  const counts: Record<string, number> = {}
  for (const t of tables) {
    const [{ n }] = await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*)::bigint AS n FROM "${t}"`)
    counts[t] = Number(n)
  }
  const keep = await db.user.findFirst({
    where: { email: { equals: keepEmail, mode: 'insensitive' } },
    select: { id: true, email: true, role: true },
  })
  const usersDeleted = await db.user.count({ where: keep ? { id: { not: keep.id } } : {} })

  log(`Tables emptied: ${JSON.stringify(counts)}`)
  log(`Users deleted: ${usersDeleted}`)
  log(keep ? `Kept: ${keep.email} (role ${keep.role} -> ADMIN, Stripe ids cleared)` : `No account for ${keepEmail}: every user is deleted. Register it in the app, then run npm run admin:grant.`)

  if (!apply) {
    log('DRY RUN: nothing written. Add --apply with WIPE_CONFIRM=wipe-production to wipe.')
    return { counts, usersDeleted, kept: keep?.email ?? null, applied: false }
  }

  await db.$transaction(async (tx) => {
    if (tables.length) await tx.$executeRawUnsafe(`TRUNCATE TABLE ${tables.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`)
    await tx.user.deleteMany({ where: keep ? { id: { not: keep.id } } : {} })
    if (keep) {
      await tx.user.update({
        where: { id: keep.id },
        data: { role: Role.ADMIN, stripeCustomerId: null, stripeAccountId: null, cancellationCount: 0, suspendedAt: null } satisfies Prisma.UserUpdateInput,
      })
    }
  }, { timeout: 60_000 })

  log('APPLIED: production wiped.')
  return { counts, usersDeleted, kept: keep?.email ?? null, applied: true }
}

function isLocalDatabase(url: string) {
  try {
    const host = new URL(url).hostname
    return host === 'localhost' || host === '127.0.0.1' || host === '::1'
  } catch {
    return false
  }
}

async function main() {
  const argv = process.argv.slice(2)
  const apply = argv.includes('--apply')
  const dbUrl = process.env.DATABASE_URL ?? ''
  if (!isLocalDatabase(dbUrl) && !argv.includes('--confirm-remote')) {
    console.error(`Refusing to touch a non-local database (${dbUrl ? new URL(dbUrl).hostname : 'DATABASE_URL unset'}) without --confirm-remote.`)
    process.exit(1)
  }
  if (apply && process.env.WIPE_CONFIRM !== CONFIRM_PHRASE) {
    console.error(`--apply also needs WIPE_CONFIRM=${CONFIRM_PHRASE} in the environment.`)
    process.exit(1)
  }
  const db = (await import('../utils/prisma')).default
  try {
    await runLaunchWipe({ db, keepEmail: parseKeepArg(argv), apply })
  } finally {
    await db.$disconnect()
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('launchWipe failed:', error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
