/**
 * LOCAL-ONLY seed for App Store screenshots taken in the iOS Simulator.
 *
 * Creates "Maya Chen" (the account the screenshots are taken as), nine other
 * verified students across the allowlisted Ontario schools, ~16 listings,
 * bookings in several states, two chats and ratings, so Home, Search, Inbox,
 * Bookings, Zoink It and Profile all have believable content.
 *
 * Safety: refuses unless DATABASE_URL points at localhost / 127.0.0.1 / ::1
 * (there is deliberately no --confirm-remote override), and refuses a live
 * Stripe key. It never calls Stripe; payment ids are fake (pi_demo_...).
 * NEVER run automatically — it is not wired into build, start or migrate.
 *
 * Idempotent: it deletes everything belonging to its own accounts (the emails
 * in SEED_USERS, with their listings, bookings, chats and reviews) and recreates
 * it. Because bookings are dated relative to today (Toronto), re-run it on the
 * day you take the screenshots.
 *
 * Usage:
 *   SEED_DEMO_PASSWORD='<password>' npm run seed:store-demo
 *
 * Photos: fill PHOTO_URLS below with verified image URLs. Entries left as
 * 'TODO' are skipped (those listings simply have no photo).
 */
import dotenv from 'dotenv'
dotenv.config()

import bcrypt from 'bcryptjs'
import { BookingStatus, DepositStatus, PaymentStatus, Prisma, ReviewObligationStatus, ReviewRole, VerificationStatus } from '@prisma/client'
import type { University } from '@prisma/client'
import prisma from '../utils/prisma'
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION } from '../config/legal'
import { getRentalDays, roundCurrency } from '../services/bookingUtils'
import {
  DAILY_PRICE_MIN,
  DEPOSIT_MAX_RENTAL_DAYS,
  DEPOSIT_MIN,
  ITEM_VALUE_MAX,
  UNIVERSITY_CAMPUSES,
  UNIVERSITY_EMAIL_DOMAINS,
  calculateRenterFeeCents,
  campusOf,
  torontoDayKey,
} from '@zoink/shared'
import { calculateCommission, calculateOwnerPayout } from '../services/paymentService'

// ── Photos ───────────────────────────────────────────────────────────────────
// Keyed by listing slug (and "avatar-<user key>" / "pickup-<listing slug>").
// Replace each 'TODO' with a verified image URL; 'TODO' entries are skipped.
export const PHOTO_URLS: Record<string, string[]> = {
  'avatar-maya': ['https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=1200&q=80'],
  'avatar-daniel': ['https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=1200&q=80'],
  'avatar-priya': ['https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=1200&q=80'],
  'avatar-liam': ['https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=1200&q=80'],
  'avatar-sofia': ['https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&w=1200&q=80'],
  'avatar-arjun': ['https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=1200&q=80'],
  'avatar-hannah': ['https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=1200&q=80'],
  'avatar-wei': ['TODO'],
  'avatar-noah': ['https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=1200&q=80'],
  'avatar-fatima': ['https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=1200&q=80'],
  'ti84': ['https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=1200&q=80'],
  'ringlight': ['https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=1200&q=80'],
  'sony-a6400': ['https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=1200&q=80', 'https://images.unsplash.com/photo-1502920917128-1aa500764cbd?auto=format&fit=crop&w=1200&q=80'],
  'dji-mini': ['https://images.unsplash.com/photo-1473968512647-3e447244af8f?auto=format&fit=crop&w=1200&q=80'],
  'drill': ['https://images.unsplash.com/photo-1504148455328-c376907d081c?auto=format&fit=crop&w=1200&q=80', 'https://images.unsplash.com/photo-1572981779307-38b8cabb2407?auto=format&fit=crop&w=1200&q=80'],
  'hammock': ['https://images.unsplash.com/photo-1530124566582-a618bc2615dc?auto=format&fit=crop&w=1200&q=80'],
  'projector': ['https://images.unsplash.com/photo-1478720568477-152d9b164e26?auto=format&fit=crop&w=1200&q=80'],
  'jbl-partybox': ['https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&w=1200&q=80', 'https://images.unsplash.com/photo-1589003077984-894e133dabab?auto=format&fit=crop&w=1200&q=80'],
  'tent': ['https://images.unsplash.com/photo-1504280390367-361c6d9f38f4?auto=format&fit=crop&w=1200&q=80'],
  'bike': ['https://images.unsplash.com/photo-1485965120184-e220f721d03e?auto=format&fit=crop&w=1200&q=80', 'https://images.unsplash.com/photo-1571068316344-75bc76f77890?auto=format&fit=crop&w=1200&q=80'],
  'switch-oled': ['https://images.unsplash.com/photo-1578303512597-81e6cc155b3e?auto=format&fit=crop&w=1200&q=80'],
  'grad-gown': ['https://images.unsplash.com/photo-1495707902641-75cac588d2e9?auto=format&fit=crop&w=1200&q=80'],
  'raspberry-pi': ['https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=1200&q=80'],
  'clrs-textbook': ['https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&w=1200&q=80'],
  'snowboard': ['https://images.unsplash.com/photo-1551698618-1dfe5d97d256?auto=format&fit=crop&w=1200&q=80'],
  'instax': ['https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?auto=format&fit=crop&w=1200&q=80'],
  'pickup-sony-a6400': ['https://images.unsplash.com/photo-1495707902641-75cac588d2e9?auto=format&fit=crop&w=1200&q=80', 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=1200&q=80'],
}

const photosFor = (key: string) => (PHOTO_URLS[key] ?? []).filter((url) => url && url !== 'TODO')

// ── Users ────────────────────────────────────────────────────────────────────
type SeedUser = {
  key: string
  firstName: string
  lastName: string
  university: University
  emailLocal: string
  /** Index into UNIVERSITY_EMAIL_DOMAINS[university]; 0 = the student address. */
  domainIndex?: number
  bio: string
}

const ME_KEY = 'maya'

const SEED_USERS: SeedUser[] = [
  { key: 'maya', firstName: 'Maya', lastName: 'Chen', university: 'UOFT', emailLocal: 'maya.chen', bio: 'Third-year, life sciences. Lending out the stuff I only use a few times a term.' },
  { key: 'daniel', firstName: 'Daniel', lastName: 'Okafor', university: 'UOFT', emailLocal: 'daniel.okafor', bio: 'UTM, commerce. Always up for a campus meetup.' },
  { key: 'priya', firstName: 'Priya', lastName: 'Raman', university: 'UOFT', emailLocal: 'priya.raman', bio: 'UTSC neuroscience. Movie nights and speakers are my thing.' },
  { key: 'liam', firstName: 'Liam', lastName: 'Tremblay', university: 'TMU', emailLocal: 'liam.tremblay', bio: 'Film production at TMU. Gear is clean and always charged.' },
  { key: 'sofia', firstName: 'Sofia', lastName: 'Alvarez', university: 'YORK', emailLocal: 'sofia.alvarez', bio: 'York, environmental studies. Weekend camper.' },
  { key: 'arjun', firstName: 'Arjun', lastName: 'Mehta', university: 'MCMASTER', emailLocal: 'arjun.mehta', bio: 'McMaster engineering. Happy to meet at the library.' },
  { key: 'hannah', firstName: 'Hannah', lastName: 'Kowalski', university: 'LAURIER', emailLocal: 'hannah.kowalski', bio: 'Laurier, business. Just graduated, clearing out the closet.' },
  { key: 'wei', firstName: 'Wei', lastName: 'Zhang', university: 'WATERLOO', emailLocal: 'wei.zhang', bio: 'Waterloo CS, on co-op in Toronto this term.' },
  { key: 'noah', firstName: 'Noah', lastName: 'Campbell', university: 'GUELPH', emailLocal: 'noah.campbell', bio: 'Guelph, back in the city most weekends.' },
  { key: 'fatima', firstName: 'Fatima', lastName: 'Hassan', university: 'ONTARIO_TECH', emailLocal: 'fatima.hassan', bio: 'Ontario Tech, a regular on the Danforth.' },
]

const emailOf = (u: SeedUser) => `${u.emailLocal}@${UNIVERSITY_EMAIL_DOMAINS[u.university][u.domainIndex ?? 0]}`

// ── Listings ─────────────────────────────────────────────────────────────────
// Where a listing is picked up:
//   { mode: 'campus', site }                  "On campus" at the owner's campus
//   { mode: 'area', lat, lng, city, ... }     "My area"; meetsOnCampus + site if they'll also bring it to campus
type Pickup =
  | { mode: 'campus'; site: string }
  | { mode: 'area'; lat: number; lng: number; city: string; address?: string; meetsOnCampus?: { site: string } }

type SeedListing = {
  slug: string
  owner: string
  title: string
  description: string
  category: string
  dailyPrice: number
  itemValue: number
  depositAmount: number
  pickup: Pickup
  /** Rating shown on the card (rolled-up, as if from past rentals). */
  rating: { avg: number; count: number }
}

const LISTINGS: SeedListing[] = [
  // Maya's own
  { slug: 'ti84', owner: 'maya', title: 'Over-Ear Wireless Headphones', description: 'Noise-cancelling, about 30 hours of battery, with the case and charging cable. Great for exam season in the library.', category: 'Electronics', dailyPrice: 5, itemValue: 160, depositAmount: 30, pickup: { mode: 'area', lat: 43.6683, lng: -79.4046, city: 'Toronto', address: 'The Annex', meetsOnCampus: { site: 'UTSG' } }, rating: { avg: 4.9, count: 7 } },
  { slug: 'ringlight', owner: 'maya', title: 'Beginner DJ Controller', description: 'Two-deck controller with USB cable and a laptop stand. Plug in and mix for a rez party or a set.', category: 'Audio/Video', dailyPrice: 8, itemValue: 90, depositAmount: 20, pickup: { mode: 'campus', site: 'UTSG' }, rating: { avg: 4.8, count: 5 } },
  // Others
  { slug: 'sony-a6400', owner: 'liam', title: 'Sony a6400 Camera Kit', description: 'Mirrorless body with the 16-50mm lens, two batteries, charger and a 64GB card. Perfect for a short film or event shoot.', category: 'Cameras', dailyPrice: 35, itemValue: 1000, depositAmount: 150, pickup: { mode: 'campus', site: 'MAIN' }, rating: { avg: 4.9, count: 11 } },
  { slug: 'dji-mini', owner: 'liam', title: 'DJI Mini 2 Drone', description: 'Folds up small, three batteries and a carry case. Registered and ready to fly, please follow campus and local rules.', category: 'Cameras', dailyPrice: 30, itemValue: 600, depositAmount: 120, pickup: { mode: 'area', lat: 43.6532, lng: -79.3832, city: 'Toronto', address: 'Dundas Square area', meetsOnCampus: { site: 'MAIN' } }, rating: { avg: 4.8, count: 6 } },
  { slug: 'drill', owner: 'daniel', title: 'DeWalt 20V Cordless Drill Set', description: 'Drill/driver with two batteries, charger and a bit set. Great for move-in day and putting furniture together.', category: 'Tools', dailyPrice: 12, itemValue: 200, depositAmount: 40, pickup: { mode: 'area', lat: 43.6618, lng: -79.4117, city: 'Toronto', address: 'Harbord Village' }, rating: { avg: 4.7, count: 9 } },
  { slug: 'hammock', owner: 'daniel', title: 'Home Tool Set (120 piece)', description: 'Screwdrivers, wrenches, pliers and sockets in a carry case. Handy for move-in day and furniture builds.', category: 'Tools', dailyPrice: 6, itemValue: 60, depositAmount: 15, pickup: { mode: 'campus', site: 'UTM' }, rating: { avg: 4.6, count: 3 } },
  { slug: 'projector', owner: 'priya', title: 'Portable Projector, 1080p', description: 'Projects up to 120" with HDMI and USB-C. Built-in speaker, remote and a short HDMI cable included.', category: 'Audio/Video', dailyPrice: 18, itemValue: 300, depositAmount: 60, pickup: { mode: 'campus', site: 'UTSC' }, rating: { avg: 4.8, count: 8 } },
  { slug: 'jbl-partybox', owner: 'priya', title: 'JBL PartyBox 110 Speaker', description: 'Loud Bluetooth speaker with lights. Charged and ready to go, with the power cable. Good for a rez party or a picnic.', category: 'Audio/Video', dailyPrice: 25, itemValue: 450, depositAmount: 80, pickup: { mode: 'area', lat: 43.6709, lng: -79.3866, city: 'Toronto', address: 'Yonge and Bloor' }, rating: { avg: 4.9, count: 12 } },
  { slug: 'tent', owner: 'sofia', title: 'Coleman 4-Person Dome Tent', description: 'Sets up in about ten minutes, fits four sleeping bags. Rainfly, stakes and footprint included.', category: 'Outdoors', dailyPrice: 15, itemValue: 250, depositAmount: 50, pickup: { mode: 'area', lat: 43.6841, lng: -79.4231, city: 'Toronto', address: 'Wychwood', meetsOnCampus: { site: 'KEELE' } }, rating: { avg: 4.7, count: 6 } },
  { slug: 'bike', owner: 'sofia', title: 'Single-Speed City Bike (Medium)', description: 'Light and easy to ride. Lock and front light included. Fits about 5\'6" to 6\'0".', category: 'Sports', dailyPrice: 14, itemValue: 450, depositAmount: 90, pickup: { mode: 'area', lat: 43.6531, lng: -79.4076, city: 'Toronto', address: 'Trinity Bellwoods' }, rating: { avg: 4.6, count: 5 } },
  { slug: 'switch-oled', owner: 'arjun', title: 'Nintendo Switch OLED + 2 Controllers', description: 'Dock, two Joy-Con pairs and Mario Kart 8. Ideal for a games night.', category: 'Electronics', dailyPrice: 14, itemValue: 450, depositAmount: 80, pickup: { mode: 'campus', site: 'MAIN' }, rating: { avg: 4.9, count: 10 } },
  { slug: 'grad-gown', owner: 'hannah', title: '50mm f/1.8 Camera Lens', description: 'Sharp prime lens for portraits and low light, with front and rear caps. Fits most mirrorless bodies via adapter.', category: 'Cameras', dailyPrice: 10, itemValue: 120, depositAmount: 25, pickup: { mode: 'campus', site: 'WATERLOO' }, rating: { avg: 5.0, count: 4 } },
  { slug: 'raspberry-pi', owner: 'wei', title: 'Studio Monitor Headphones', description: 'Closed-back, wired with a coiled cable and a 3.5mm adapter. Good for editing and mixing.', category: 'Electronics', dailyPrice: 9, itemValue: 190, depositAmount: 40, pickup: { mode: 'area', lat: 43.6555, lng: -79.4010, city: 'Toronto', address: 'Kensington Market' }, rating: { avg: 4.8, count: 5 } },
  { slug: 'clrs-textbook', owner: 'wei', title: 'Introduction to Algorithms (CLRS), 4th ed.', description: 'Clean copy, a few pencil notes. Rent it for the term instead of buying.', category: 'Books', dailyPrice: 5, itemValue: 140, depositAmount: 20, pickup: { mode: 'area', lat: 43.6555, lng: -79.4010, city: 'Toronto', address: 'Kensington Market' }, rating: { avg: 4.7, count: 3 } },
  { slug: 'snowboard', owner: 'noah', title: 'All-mountain skis + poles (170cm)', description: 'All-mountain skis with poles, freshly waxed. Bindings fit boots size 8 to 11. No boots or helmet.', category: 'Sports', dailyPrice: 22, itemValue: 450, depositAmount: 90, pickup: { mode: 'area', lat: 43.6662, lng: -79.4192, city: 'Toronto', address: 'High Park' }, rating: { avg: 4.8, count: 7 } },
  { slug: 'instax', owner: 'fatima', title: 'Fujifilm Instax Mini 11', description: 'Instant camera with a fresh battery set. Film is not included, bring your own pack of 10.', category: 'Cameras', dailyPrice: 6, itemValue: 100, depositAmount: 20, pickup: { mode: 'area', lat: 43.6770, lng: -79.3480, city: 'Toronto', address: 'The Danforth' }, rating: { avg: 4.9, count: 4 } },
]

// How each user's profile rating reads (all reviews received, as if from past
// rentals). Maya: 4.8 across 14 reviews.
const REPUTATION: Record<string, { count: number; rentals: number; lender: number; renter: number }> = {
  maya: { count: 14, rentals: 13, lender: 4.8, renter: 4.9 },
  daniel: { count: 12, rentals: 12, lender: 4.7, renter: 4.8 },
  priya: { count: 15, rentals: 14, lender: 4.9, renter: 4.8 },
  liam: { count: 17, rentals: 16, lender: 4.9, renter: 4.9 },
  sofia: { count: 11, rentals: 10, lender: 4.7, renter: 4.8 },
  arjun: { count: 10, rentals: 10, lender: 4.9, renter: 4.9 },
  hannah: { count: 6, rentals: 6, lender: 5.0, renter: 4.9 },
  wei: { count: 8, rentals: 8, lender: 4.8, renter: 4.8 },
  noah: { count: 7, rentals: 7, lender: 4.8, renter: 4.7 },
  fatima: { count: 5, rentals: 5, lender: 4.9, renter: 4.8 },
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function isLocalDatabase(url: string) {
  try {
    const host = new URL(url).hostname
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]'
  } catch {
    return false
  }
}

/** A rental day `days` from today (Toronto), as the app sends one: that day at midnight UTC. */
function dayOffset(days: number) {
  const d = new Date(`${torontoDayKey()}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d
}

const HOUR = 60 * 60 * 1000
const MINUTE = 60 * 1000

function pricing(listing: SeedListing, startDate: Date, endDate: Date) {
  const days = getRentalDays(startDate, endDate)
  if (listing.depositAmount > 0 && days > DEPOSIT_MAX_RENTAL_DAYS) {
    throw new Error(`Seed bug: ${listing.slug} has a deposit but the booking is ${days} days.`)
  }
  const totalPrice = roundCurrency(listing.dailyPrice * days)
  return {
    totalPrice: new Prisma.Decimal(totalPrice),
    depositAmount: new Prisma.Decimal(listing.depositAmount),
    commissionAmount: new Prisma.Decimal(calculateCommission(totalPrice)),
    ownerPayout: new Prisma.Decimal(calculateOwnerPayout(totalPrice)),
    renterFeeCents: calculateRenterFeeCents(Math.round(totalPrice * 100)),
  }
}

function validateListing(l: SeedListing) {
  if (l.dailyPrice < DAILY_PRICE_MIN) throw new Error(`${l.slug}: dailyPrice below ${DAILY_PRICE_MIN}.`)
  if (l.itemValue > ITEM_VALUE_MAX) throw new Error(`${l.slug}: itemValue above ${ITEM_VALUE_MAX}.`)
  if (l.depositAmount > l.itemValue) throw new Error(`${l.slug}: deposit exceeds item value.`)
  if (l.depositAmount !== 0 && l.depositAmount < DEPOSIT_MIN) throw new Error(`${l.slug}: deposit below ${DEPOSIT_MIN}.`)
  if (l.title.length > 80 || l.description.length > 1000) throw new Error(`${l.slug}: title/description too long.`)
}

// ── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  // Hard safety rules first, before anything touches the database.
  const dbUrl = process.env.DATABASE_URL ?? ''
  if (!isLocalDatabase(dbUrl)) {
    throw new Error('Refusing to run: DATABASE_URL must point at localhost, 127.0.0.1 or ::1. This seed is local-only.')
  }
  if ((process.env.STRIPE_SECRET_KEY ?? '').startsWith('sk_live')) {
    throw new Error('Refusing to run: STRIPE_SECRET_KEY is a live key.')
  }
  const password = process.env.SEED_DEMO_PASSWORD
  if (!password) throw new Error('SEED_DEMO_PASSWORD is required.')

  LISTINGS.forEach(validateListing)

  const emails = SEED_USERS.map(emailOf)

  // ── Wipe a previous run ────────────────────────────────────────────────────
  const old = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } })
  const oldIds = old.map((u) => u.id)
  if (oldIds.length > 0) {
    await prisma.notification.deleteMany({ where: { userId: { in: oldIds } } })
    await prisma.report.deleteMany({ where: { reporterId: { in: oldIds } } })
    await prisma.dispute.deleteMany({ where: { raisedByUserId: { in: oldIds } } })
    // Events, reviews and review obligations cascade from the booking.
    await prisma.booking.deleteMany({ where: { OR: [{ renterId: { in: oldIds } }, { ownerId: { in: oldIds } }] } })
    // Messages cascade from the conversation.
    await prisma.conversation.deleteMany({ where: { OR: [{ renterId: { in: oldIds } }, { ownerId: { in: oldIds } }] } })
    // Images cascade from the listing.
    await prisma.listing.deleteMany({ where: { ownerId: { in: oldIds } } })
    // Reputation, blocks and verification tokens cascade from the user.
    await prisma.user.deleteMany({ where: { id: { in: oldIds } } })
  }

  // ── Users ──────────────────────────────────────────────────────────────────
  const passwordHash = await bcrypt.hash(password, 10)
  const now = new Date()
  const users: Record<string, { id: string; university: University }> = {}
  for (const u of SEED_USERS) {
    const avatar = photosFor(`avatar-${u.key}`)[0] ?? null
    const created = await prisma.user.create({
      data: {
        email: emailOf(u),
        passwordHash,
        firstName: u.firstName,
        lastName: u.lastName,
        bio: u.bio,
        avatarUrl: avatar,
        university: u.university,
        verificationStatus: VerificationStatus.VERIFIED,
        verifiedAt: now,
        termsAcceptedAt: now,
        termsVersion: CURRENT_TERMS_VERSION,
        privacyAcceptedAt: now,
        privacyVersion: CURRENT_PRIVACY_VERSION,
        ageAttestedAt: now,
      },
    })
    users[u.key] = { id: created.id, university: u.university }
  }
  const maya = users[ME_KEY]

  // ── Listings ───────────────────────────────────────────────────────────────
  const listings: Record<string, { id: string; spec: SeedListing }> = {}
  for (const spec of LISTINGS) {
    const owner = users[spec.owner]
    const p = spec.pickup
    let location: { latitude: number; longitude: number; city: string; address: string | null }
    let campusFields: { pickupOnCampus: boolean; meetsOnCampus: boolean; campus: University | null; campusSite: string | null }
    if (p.mode === 'campus') {
      if (!UNIVERSITY_CAMPUSES[owner.university].some((c) => c.id === p.site)) throw new Error(`${spec.slug}: unknown campus ${p.site}.`)
      const c = campusOf(owner.university, p.site)
      location = { latitude: c.latitude, longitude: c.longitude, city: c.city, address: c.address }
      campusFields = { pickupOnCampus: true, meetsOnCampus: false, campus: owner.university, campusSite: c.id }
    } else {
      location = { latitude: p.lat, longitude: p.lng, city: p.city, address: p.address ?? null }
      campusFields = p.meetsOnCampus
        ? { pickupOnCampus: false, meetsOnCampus: true, campus: owner.university, campusSite: campusOf(owner.university, p.meetsOnCampus.site).id }
        : { pickupOnCampus: false, meetsOnCampus: false, campus: null, campusSite: null }
    }
    const created = await prisma.listing.create({
      data: {
        title: spec.title,
        description: spec.description,
        category: spec.category,
        dailyPrice: new Prisma.Decimal(spec.dailyPrice),
        itemValue: new Prisma.Decimal(spec.itemValue),
        depositAmount: new Prisma.Decimal(spec.depositAmount),
        isAvailable: true,
        avgRating: spec.rating.avg,
        reviewCount: spec.rating.count,
        ...location,
        ...campusFields,
        ownerId: owner.id,
      },
    })
    const urls = photosFor(spec.slug)
    if (urls.length > 0) {
      await prisma.listingImage.createMany({ data: urls.map((url, order) => ({ listingId: created.id, url, order })) })
    }
    listings[spec.slug] = { id: created.id, spec }
  }

  // ── Conversations ──────────────────────────────────────────────────────────
  async function conversation(slug: string, renterKey: string, messages: { from: 'renter' | 'owner'; body: string; minsAgo: number }[]) {
    const listing = listings[slug]
    const renter = users[renterKey]
    const owner = users[listing.spec.owner]
    const convo = await prisma.conversation.create({ data: { listingId: listing.id, renterId: renter.id, ownerId: owner.id } })
    for (const m of messages) {
      await prisma.message.create({
        data: {
          conversationId: convo.id,
          senderId: m.from === 'renter' ? renter.id : owner.id,
          body: m.body,
          createdAt: new Date(Date.now() - m.minsAgo * MINUTE),
        },
      })
    }
    return convo.id
  }

  // Maya renting Liam's camera.
  const sonyConvo = await conversation('sony-a6400', 'maya', [
    { from: 'renter', minsAgo: 300, body: 'Hi Liam! Is the Sony kit still free today and tomorrow? I have a short film shoot for my media class.' },
    { from: 'owner', minsAgo: 285, body: 'Hey Maya, yes it is. Both batteries are charged and the card is empty.' },
    { from: 'renter', minsAgo: 270, body: 'Perfect, I just sent the request.' },
    { from: 'owner', minsAgo: 240, body: 'Accepted! I can meet you on campus today, anywhere between 4 and 6 works for me.' },
    { from: 'renter', minsAgo: 235, body: 'Great. Could we meet at the Ted Rogers School entrance on Bay at 4:30?' },
    { from: 'owner', minsAgo: 220, body: 'Works for me. I will be in a green jacket with the camera bag.' },
    { from: 'renter', minsAgo: 215, body: 'See you then, thanks so much!' },
  ])

  // Fatima asking to rent Maya's DJ controller.
  const ringConvo = await conversation('ringlight', 'fatima', [
    { from: 'renter', minsAgo: 180, body: 'Hi Maya, is the DJ controller available next week? I am playing a small set on Thursday.' },
    { from: 'owner', minsAgo: 150, body: 'Hi Fatima! It is free then. I just saw your request and will accept it shortly.' },
    { from: 'renter', minsAgo: 140, body: 'Thank you! Could we meet at Robarts Library, front entrance?' },
    { from: 'owner', minsAgo: 120, body: 'Sure, Robarts works. I will bring the USB cable and the laptop stand too.' },
    { from: 'renter', minsAgo: 115, body: 'Perfect, I will message when I am close.' },
  ])

  // ── Bookings ───────────────────────────────────────────────────────────────
  const fakeIds = (tag: string) => ({
    stripePaymentIntentId: `pi_demo_${tag}_rent`,
    stripeDepositPaymentIntentId: `pi_demo_${tag}_dep`,
  })

  type BookingExtras = Partial<Prisma.BookingUncheckedCreateInput>
  async function booking(slug: string, renterKey: string, start: number, end: number, extras: BookingExtras & { status: BookingStatus }, conversationId?: string) {
    const listing = listings[slug]
    const startDate = dayOffset(start)
    const endDate = dayOffset(end)
    return prisma.booking.create({
      data: {
        startDate,
        endDate,
        ...pricing(listing.spec, startDate, endDate),
        ...extras,
        listingId: listing.id,
        renterId: users[renterKey].id,
        ownerId: users[listing.spec.owner].id,
        conversationId: conversationId ?? null,
      },
    })
  }

  // 1. Maya picks up the Sony kit today; Liam has documented the handoff, so
  //    Zoink It shows his photos and Maya's confirm step.
  await booking('sony-a6400', 'maya', 0, 1, {
    status: BookingStatus.PICKUP_PENDING,
    paymentStatus: PaymentStatus.AUTHORIZED,
    depositStatus: DepositStatus.AUTHORIZED,
    paidAt: new Date(Date.now() - 4 * HOUR),
    ...fakeIds('sony'),
    pickupPhotos: photosFor('pickup-sony-a6400'),
    handoffInitiatedAt: new Date(),
  }, sonyConvo)

  // 2. Active rental: Maya has Daniel's drill, started yesterday, due tomorrow.
  const drillStart = dayOffset(-1)
  await booking('drill', 'maya', -1, 1, {
    status: BookingStatus.ACTIVE,
    paymentStatus: PaymentStatus.CAPTURED,
    depositStatus: DepositStatus.AUTHORIZED,
    paidAt: new Date(drillStart.getTime() - 2 * HOUR),
    pickedUpAt: new Date(drillStart.getTime() + 17 * HOUR),
    ...fakeIds('drill'),
  })

  // 3. Completed rental: Maya rented Priya's speaker two weeks ago; a review each way.
  const jblStart = dayOffset(-14)
  const jblEnd = dayOffset(-13)
  const returnedAt = new Date(jblEnd.getTime() + 22 * HOUR)
  const jbl = await booking('jbl-partybox', 'maya', -14, -13, {
    status: BookingStatus.COMPLETED,
    paymentStatus: PaymentStatus.PAID_OUT,
    depositStatus: DepositStatus.RELEASED,
    paidAt: jblStart,
    pickedUpAt: new Date(jblStart.getTime() + 17 * HOUR),
    returnedAt,
    completedAt: returnedAt,
    payoutSentAt: new Date(returnedAt.getTime() + 24 * HOUR),
    ...fakeIds('jbl'),
  })
  const renterReview = await prisma.review.create({
    data: {
      reviewerRole: ReviewRole.RENTER,
      scoreA: 5, scoreB: 5, scoreC: 5,
      itemRating: 5,
      itemNotes: 'Sounded great and was fully charged. Priya was easy to coordinate with.',
      reviewerId: maya.id,
      revieweeId: users.priya.id,
      bookingId: jbl.id,
    },
  })
  const lenderReview = await prisma.review.create({
    data: {
      reviewerRole: ReviewRole.LENDER,
      scoreA: 5, scoreB: 5, scoreC: 5,
      personNotes: 'Maya returned it on time and in perfect shape. Would lend to again.',
      reviewerId: users.priya.id,
      revieweeId: maya.id,
      bookingId: jbl.id,
    },
  })
  await prisma.reviewObligation.createMany({
    data: [
      { bookingId: jbl.id, userId: maya.id, targetUserId: users.priya.id, reviewerRole: ReviewRole.RENTER, status: ReviewObligationStatus.SUBMITTED, submittedReviewId: renterReview.id },
      { bookingId: jbl.id, userId: users.priya.id, targetUserId: maya.id, reviewerRole: ReviewRole.LENDER, status: ReviewObligationStatus.SUBMITTED, submittedReviewId: lenderReview.id },
    ],
  })

  // 4. Pending request on Maya's own listing: Fatima wants the DJ controller next week.
  await booking('ringlight', 'fatima', 3, 4, {
    status: BookingStatus.PENDING,
    paymentStatus: PaymentStatus.PENDING_AUTH,
  }, ringConvo)

  // ── Reputation ─────────────────────────────────────────────────────────────
  // The profile reads UserReputation. The two real reviews above are part of
  // Maya's and Priya's counts; the rest are earlier rentals that aren't seeded
  // as rows, so the numbers are set directly rather than recomputed.
  for (const u of SEED_USERS) {
    const r = REPUTATION[u.key]
    const dec = (n: number) => new Prisma.Decimal(n.toFixed(2))
    await prisma.userReputation.create({
      data: {
        userId: users[u.key].id,
        reviewsReceivedCount: r.count,
        rentalsCompletedCount: r.rentals,
        overallLenderRating: dec(r.lender),
        overallRenterRating: dec(r.renter),
        lenderAccuracyAvg: dec(r.lender),
        lenderConditionAvg: dec(r.lender),
        lenderCommunicationAvg: dec(Math.min(5, r.lender + 0.1)),
        renterReliabilityAvg: dec(r.renter),
        renterCareAvg: dec(r.renter),
        renterCommunicationAvg: dec(Math.min(5, r.renter + 0.1)),
      },
    })
  }

  console.log('Store demo seed ready.')
  console.log(`  Log in as:  ${emailOf(SEED_USERS[0])}  (password: SEED_DEMO_PASSWORD)`)
  console.log(`  Users: ${SEED_USERS.length}   Listings: ${LISTINGS.length}   Bookings: 4   Conversations: 2`)
  console.log(`  Photos missing (TODO): ${LISTINGS.filter((l) => photosFor(l.slug).length === 0).length} listings`)
  await (prisma as any).$disconnect?.()
}

if (require.main === module) {
  main().catch(async (err) => {
    console.error(err)
    await (prisma as any).$disconnect?.()
    process.exit(1)
  })
}
