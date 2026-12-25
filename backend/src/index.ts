import dotenv from 'dotenv'

// Load .env only when not in test mode — integration tests load .env.test
// via setup.ts before this module is imported. Running dotenv.config() here
// during tests would overwrite DATABASE_URL (and other vars) back to the dev
// values from .env, breaking the test DB connection.
//
// This must run before any of the imports below: several of them
// (routers -> controllers -> services -> utils/prisma.ts) construct the
// Prisma connection Pool at module-load time using process.env.DATABASE_URL,
// so if dotenv.config() ran after those imports, the Pool would be built
// with an empty DATABASE_URL.
if (process.env.NODE_ENV !== 'test') {
  dotenv.config()
}

import { assertSafeProductionConfig } from './config/productionGuards'
assertSafeProductionConfig()

// Must be imported (and thus initialized) before anything else below so
// Sentry is capturing from the earliest possible point in the app.
import './instrument'

import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import compression from 'compression'
import cron from 'node-cron'
import authRouter from './routes/auth'
import usersRouter from './routes/users'
import listingsRouter from './routes/listings'
import bookingsRouter from './routes/bookings'
import conversationsRouter from './routes/conversations'
import reviewsRouter from './routes/reviews'
import disputesRouter from './routes/disputes'
import reportsRouter from './routes/reports'
import adminRouter from './routes/admin'
import { stripeWebhook } from './middleware/controllers/stripeWebhookController'
import { requireAuth } from './middleware/requireAuth'
import { requireVerified } from './middleware/requiredVerified'
import { getStripeConnectStatus } from './middleware/controllers/userController'
import {
  cleanupStaleHandoffs,
  releaseDuePayouts,
  releaseDueDeposits,
  cancelNoShows,
  expireUnconfirmedBookings,
  flagOverdueRentals,
  retryDepositCompensations,
  purgeOldMessages,
  purgeOldDisputesAndReports,
  purgeOldHandoffPhotos,
  purgeOldVerificationTokens,
  purgeUnverifiedAccounts,
} from './services/cleanupJob'
import { linkCapturedDeposits, reconcileStripePayments } from './services/reconciliationJob'
import { logMetricsSnapshot } from './services/metricsSnapshot'
import { errorHandler } from './middleware/errorHandler'
import { globalLimiter, payoutStatusLimiter } from './middleware/rateLimiter'
import { createShutdown, InFlight } from './utils/shutdown'
import prisma, { pingDatabase } from './utils/prisma'

const app = express()
const PORT = process.env.PORT || 3000

// Railway's edge is the one proxy in front of the app, so trust exactly one
// hop (req.protocol, req.secure). req.ip then resolves to the edge's address,
// not the client's; rate limits key on clientIp() (X-Real-IP) instead — see
// middleware/rateLimiter.ts.
app.set('trust proxy', 1)

app.use(helmet())
// The API only serves the native app, which isn't subject to CORS, so no
// browser origin is granted access (this used to answer every origin with *).
app.use(cors({ origin: false }))
// gzip (or brotli, if the client asks) for any response over 1 KB: list
// pages and listing JSON shrink 70-85%. The ETag Express adds is computed on
// the uncompressed body, so revalidation still answers 304.
app.use(compression())
// Stripe webhook is authenticated via signature, not by rate limit — keep it
// exempt so a burst of legitimate webhook deliveries/retries never gets
// dropped by the blanket limiter below.
app.post('/stripe/webhook', express.raw({ type: 'application/json' }), stripeWebhook)
app.use(globalLimiter)
app.use(express.json())

app.get('/', (req, res) => {
  res.json({ status: 'ok', message: 'Zoink API' })
})

// Answers 503 when the database doesn't respond within 3 s, so a deploy whose
// health check fails never takes traffic and uptime monitors see an outage.
const HEALTH_DB_TIMEOUT_MS = 3_000
app.get('/health', async (_req, res) => {
  let timer: NodeJS.Timeout | undefined
  try {
    await Promise.race([
      pingDatabase(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('database ping timed out')), HEALTH_DB_TIMEOUT_MS)
      }),
    ])
    res.json({ status: 'ok', message: 'Zoink API is running', database: 'ok' })
  } catch {
    res.status(503).json({ status: 'error', message: 'Database unavailable', database: 'unavailable' })
  } finally {
    clearTimeout(timer)
  }
})

function sendStripeConnectRedirectPage(res: express.Response, title: string, message: string) {
  res.type('html').send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        background: #f4ede1;
        color: #101510;
      }
      main {
        width: min(420px, calc(100vw - 40px));
        text-align: center;
      }
      h1 {
        font-size: 28px;
        margin: 0 0 12px;
      }
      p {
        color: #4d5a4d;
        line-height: 1.5;
        margin: 0 0 24px;
      }
      a {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-height: 48px;
        padding: 0 22px;
        border-radius: 12px;
        background: #0fff50;
        color: #071107;
        font-weight: 800;
        text-decoration: none;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>${title}</h1>
      <p>${message}</p>
      <a href="zoink://">Open Zoink</a>
    </main>
  </body>
</html>`)
}

app.get('/stripe-return', (_req, res) => {
  sendStripeConnectRedirectPage(res, 'Payout setup complete', 'Return to Zoink and refresh your profile to see your payout status.')
})

app.get('/stripe-refresh', (_req, res) => {
  sendStripeConnectRedirectPage(res, 'Payout setup needs another try', 'Your Stripe setup link expired. Open Zoink and start payout setup again.')
})

app.get('/stripe/connect/status', requireAuth, requireVerified, payoutStatusLimiter, getStripeConnectStatus)

app.use('/auth', authRouter)
app.use('/users', usersRouter)
app.use('/listings', listingsRouter)
app.use('/bookings', bookingsRouter)
app.use('/conversations', conversationsRouter)
app.use('/reviews', reviewsRouter)
app.use('/disputes', disputesRouter)
app.use('/reports', reportsRouter)
app.use('/admin', adminRouter)

app.use(errorHandler)

// Cron ticks register here so a shutdown waits for a running job to finish.
const inFlightJobs = new InFlight()
const cronTasks: { stop: () => unknown }[] = []

if (process.env.NODE_ENV !== 'test') {
  cronTasks.push(cron.schedule('*/15 * * * *', () => inFlightJobs.run(async () => {
    try {
      const handoffs = await cleanupStaleHandoffs()
      const payouts = await releaseDuePayouts()
      const deposits = await releaseDueDeposits()
      const noShows = await cancelNoShows()
      const expired = await expireUnconfirmedBookings()
      const overdue = await flagOverdueRentals()
      const linkedDeposits = await linkCapturedDeposits()
      const depositCompensations = await retryDepositCompensations()
      const verificationCodes = await purgeOldVerificationTokens()
      const unverifiedAccounts = await purgeUnverifiedAccounts()
      console.log('Cleanup job completed:', { handoffs, payouts, deposits, noShows, expired, overdue, linkedDeposits, depositCompensations, verificationCodes, unverifiedAccounts })
    } catch (error) {
      console.error('Cleanup job failed:', error)
    }
  })))

  cronTasks.push(cron.schedule('0 * * * *', () => inFlightJobs.run(async () => {
    try {
      const result = await reconcileStripePayments()
      console.log('Reconciliation job completed:', result)
    } catch (error) {
      console.error('Reconciliation job failed:', error)
    }
  })))

  // The owner's dashboard reads the newest of these from the last hour of logs.
  cronTasks.push(cron.schedule('5,20,35,50 * * * *', () => inFlightJobs.run(async () => {
    try {
      await logMetricsSnapshot()
    } catch (error) {
      console.error('Metrics snapshot failed:', error)
    }
  })))

  // Retention sweeps (privacy.md §7) — not time-critical the way a payout or
  // deposit release is, so once a day is plenty. See cleanupJob.ts's
  // "Retention sweeps" section for what each one does and deliberately
  // doesn't do.
  cronTasks.push(cron.schedule('0 3 * * *', () => inFlightJobs.run(async () => {
    try {
      const messages = await purgeOldMessages()
      const disputesAndReports = await purgeOldDisputesAndReports()
      const handoffPhotos = await purgeOldHandoffPhotos()
      console.log('Retention sweep completed:', { messages, disputesAndReports, handoffPhotos })
    } catch (error) {
      console.error('Retention sweep failed:', error)
    }
  })))

  console.log('Scheduled cleanup job every 15 minutes, reconciliation job every hour, metrics snapshot every 15 minutes, and retention sweep daily at 3am.')
}

// Don't start the HTTP server when running under the test suite — supertest
// binds its own ephemeral port by calling app.listen() internally. Starting
// the server here would race with other test files and hit EADDRINUSE.
if (process.env.NODE_ENV !== 'test') {
  const server = app.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`Zoink API running on port ${PORT} across all interfaces (0.0.0.0)`)
  })

  server.on('error', (e: any) => {
    if (e.code === 'EADDRINUSE') {
      console.error(`\n❌ Port ${PORT} is already in use! Please kill the process using it.`)
      process.exit(1)
    } else {
      console.error('Server error:', e)
    }
  })

  // Stop taking connections and cron ticks, let running requests and jobs
  // finish (up to 25 s, inside Railway's grace period), then disconnect.
  const shutdown = createShutdown({
    server,
    tasks: cronTasks,
    inFlight: inFlightJobs,
    disconnect: () => prisma.$disconnect(),
    exit: (code) => process.exit(code),
  })
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
  process.on('SIGINT', () => void shutdown('SIGINT'))
}

export default app
