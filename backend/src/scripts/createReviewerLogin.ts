/**
 * Creates (or resets) the two App Review logins on a LIVE database, with no
 * listings, bookings or Stripe calls: reviewer@zoink.app (main login) and
 * reviewer-delete@zoink.app (for trying Delete account). Both are verified
 * and have accepted the current Terms and Privacy, so they skip the email
 * code and the acceptance screen. Use this instead of seedReviewerAccount.ts
 * once Stripe is live (that seed refuses live keys and adds demo listings that
 * real users would see).
 *
 * Usage (prod, e.g. inside `railway ssh`):
 *   REVIEWER_PASSWORD='<strong>' DELETION_REVIEWER_PASSWORD='<another>' \
 *     npx ts-node src/scripts/createReviewerLogin.ts --confirm-remote
 */
import dotenv from 'dotenv'
dotenv.config()

import bcrypt from 'bcryptjs'
import { VerificationStatus } from '@prisma/client'
import prisma from '../utils/prisma'
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION } from '../config/legal'
import { DEFAULT_DELETION_REVIEWER_EMAIL, DEFAULT_REVIEWER_EMAIL } from '../config/reviewerAccounts'

function isLocalDatabase(url: string) {
  try {
    const host = new URL(url).hostname
    return host === 'localhost' || host === '127.0.0.1' || host === '::1'
  } catch {
    return false
  }
}

async function upsertLogin(email: string, firstName: string, lastName: string, bio: string, password: string) {
  const now = new Date()
  const fields = {
    passwordHash: await bcrypt.hash(password, 10),
    firstName,
    lastName,
    bio,
    university: null,
    verificationStatus: VerificationStatus.VERIFIED,
    verifiedAt: now,
    termsAcceptedAt: now,
    termsVersion: CURRENT_TERMS_VERSION,
    privacyAcceptedAt: now,
    privacyVersion: CURRENT_PRIVACY_VERSION,
    ageAttestedAt: now,
    deletedAt: null,
    suspendedAt: null,
  }
  return prisma.user.upsert({ where: { email }, update: fields, create: { email, ...fields } })
}

async function main() {
  const password = process.env.REVIEWER_PASSWORD ?? ''
  const deletionPassword = process.env.DELETION_REVIEWER_PASSWORD ?? ''
  const dbUrl = process.env.DATABASE_URL ?? ''
  if (password.length < 10 || deletionPassword.length < 10) {
    throw new Error('REVIEWER_PASSWORD and DELETION_REVIEWER_PASSWORD are required (10+ characters).')
  }
  if (!isLocalDatabase(dbUrl) && !process.argv.includes('--confirm-remote')) {
    throw new Error('Refusing a non-local database without --confirm-remote.')
  }
  const reviewer = await upsertLogin(DEFAULT_REVIEWER_EMAIL, 'App', 'Reviewer', 'Apple App Review account.', password)
  const deletion = await upsertLogin(
    DEFAULT_DELETION_REVIEWER_EMAIL,
    'Delete',
    'Tester',
    'Apple App Review account for trying Delete account.',
    deletionPassword,
  )
  console.log(`Ready: ${reviewer.email} and ${deletion.email} (verified, terms accepted, no listings).`)
}

if (require.main === module) {
  main()
    .catch((err) => {
      console.error(err)
      process.exitCode = 1
    })
    .finally(() => (prisma as any).$disconnect?.())
}
