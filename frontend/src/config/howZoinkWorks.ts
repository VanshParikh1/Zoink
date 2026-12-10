import {
  COMMISSION_MIN_CENTS,
  COMMISSION_RATE,
  DAILY_PRICE_MIN,
  DEPOSIT_HOLD_HOURS,
  DEPOSIT_MAX_RENTAL_DAYS,
  HANDOFF_PHOTOS_MAX,
  HANDOFF_PHOTOS_MIN,
  LISTING_PHOTOS_MAX,
  MAX_RENTAL_DAYS,
  PAYOUT_HOLD_HOURS,
  RENTER_FEE_MIN_CENTS,
  RENTER_FEE_RATE,
  ZOINK_TAP_WINDOW_MS,
} from '@zoink/shared'
import type { GuideKind } from '../services/guideState'
import type { GuideVisualKind } from '../components/GuideVisual'

// Copy for the "How Zoink works" guide. Every number comes from @zoink/shared,
// the same constants the backend enforces, so the guide can't drift from
// what the app actually does.

export type GuideCard = { visual: GuideVisualKind; title: string; body: string }

export type Guide = {
  title: string
  tagline: string
  icon: 'shopping-bag' | 'dollar-sign'
  cards: GuideCard[]
  cta: string
}

const pct = (rate: number) => `${Number((rate * 100).toFixed(1))}%`
const dollars = (cents: number) => `$${(cents / 100).toFixed(0)}`
const photos = `${HANDOFF_PHOTOS_MIN}–${HANDOFF_PHOTOS_MAX} photos`
const tapMinutes = Math.round(ZOINK_TAP_WINDOW_MS / 60_000)

export const GUIDES: Record<GuideKind, Guide> = {
  renting: {
    title: 'How renting works',
    tagline: 'Borrow what you need from students nearby.',
    icon: 'shopping-bag',
    cta: 'Start browsing',
    cards: [
      {
        visual: 'browse',
        title: 'Find it',
        body: 'Browse what people near you have listed, or search by name or category. Each listing shows its photos, price per day, any deposit, and where to meet.',
      },
      {
        visual: 'request',
        title: 'Request your dates',
        body: `Pick your dates (up to ${MAX_RENTAL_DAYS} days, or ${DEPOSIT_MAX_RENTAL_DAYS} if the item has a deposit) and send a request. The lender accepts or declines, and you can message them anytime.`,
      },
      {
        visual: 'pay',
        title: 'Pay in the app',
        body: `Once you're accepted, pay in the app. Your card is held for the rental price plus a ${pct(RENTER_FEE_RATE)} service fee (${dollars(RENTER_FEE_MIN_CENTS)} minimum), and it's only charged at pickup. A deposit, if there is one, is a separate hold, not a charge.`,
      },
      {
        visual: 'pickup',
        title: 'Zoink It at pickup',
        body: `Meet on campus or nearby. The lender adds ${photos} of the item, then you both tap Zoink It within ${tapMinutes} minutes. That's when your rent is charged.`,
      },
      {
        visual: 'return',
        title: 'Return it',
        body: `Meet again and Zoink It at return: this time you add the ${photos} and you both tap. Your deposit is released ${DEPOSIT_HOLD_HOURS} hours later unless a problem is reported.`,
      },
    ],
  },
  lending: {
    title: 'How lending works',
    tagline: 'Earn from things you already own.',
    icon: 'dollar-sign',
    cta: 'List an item',
    cards: [
      {
        visual: 'list',
        title: 'List it',
        body: `Add up to ${LISTING_PHOTOS_MAX} photos, a price per day (from $${DAILY_PRICE_MIN}) and an optional security deposit. Say where you'll meet: on campus or nearby.`,
      },
      {
        visual: 'payouts',
        title: 'Set up payouts',
        body: 'Connect Stripe once from your Profile. You need it before you can accept a booking, and it takes a few minutes.',
      },
      {
        visual: 'accept',
        title: 'Accept requests',
        body: 'Requests land under Requests. Accept the ones that work for you, then agree on a time and spot in messages.',
      },
      {
        visual: 'handoff',
        title: 'Zoink It at pickup and return',
        body: `At pickup you add ${photos} of the item; at return the renter does. Each time, you both tap Zoink It within ${tapMinutes} minutes. The photos are your record if anything goes wrong.`,
      },
      {
        visual: 'paid',
        title: 'Get paid',
        body: `Zoink keeps ${pct(COMMISSION_RATE)} of the rental price (${dollars(COMMISSION_MIN_CENTS)} minimum). The rest is paid out ${PAYOUT_HOLD_HOURS} hours after the return, and you have those ${PAYOUT_HOLD_HOURS} hours to report a problem.`,
      },
    ],
  },
}
