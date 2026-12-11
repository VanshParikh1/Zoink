import type { University } from '../generated/prisma-models'

// Single source of truth for the student-email allowlist used at
// registration (backend RegisterSchema and the app's inline check). Keys must
// stay in sync with the `University` enum in backend/prisma/schema.prisma —
// see the comment above that enum. The first domain of each school is its
// student address, shown in hints; the rest are also accepted. A domain only
// matches exactly (`@mail.utoronto.ca` does not admit `@x.mail.utoronto.ca`).
// Student addresses only (owner decision D-8, 2026-11-17).
export const UNIVERSITY_EMAIL_DOMAINS: Record<University, readonly string[]> = {
  UOFT: ['mail.utoronto.ca'],
  // ryerson.ca: TMU's pre-2022 address, still in use by some students.
  TMU: ['torontomu.ca', 'ryerson.ca'],
  LAURIER: ['mylaurier.ca'],
  YORK: ['my.yorku.ca'],
  ONTARIO_TECH: ['ontariotechu.net'],
  MCMASTER: ['mcmaster.ca'],
  WATERLOO: ['uwaterloo.ca'],
  GUELPH: ['uoguelph.ca'],
}

// Domains sign-up no longer accepts (staff and faculty addresses, D-8).
// Accounts already on them keep working (login has no domain check); these
// only keep their school label (universityForEmail).
const RETIRED_UNIVERSITY_DOMAINS: Partial<Record<University, readonly string[]>> = {
  UOFT: ['utoronto.ca'],
  YORK: ['yorku.ca'],
  ONTARIO_TECH: ['ontariotechu.ca'],
}

/** Each school's student email domain, for placeholders and hints. */
export const UNIVERSITY_DOMAINS = Object.fromEntries(
  Object.entries(UNIVERSITY_EMAIL_DOMAINS).map(([key, domains]) => [key, domains[0]]),
) as Record<University, string>

/** True when `email` is at one of `university`'s domains. */
export function isUniversityEmail(university: University, email: string) {
  const domain = email.trim().toLowerCase().split('@')[1]
  return Boolean(domain) && UNIVERSITY_EMAIL_DOMAINS[university].includes(domain)
}

/** The school whose domain `email` is at, or null. Knows the retired
 *  domains too, so an existing account on one keeps its school. */
export function universityForEmail(email: string | null | undefined): University | null {
  const domain = email?.trim().toLowerCase().split('@')[1]
  if (!domain) return null
  const keys = Object.keys(UNIVERSITY_EMAIL_DOMAINS) as University[]
  return (
    keys.find((key) => UNIVERSITY_EMAIL_DOMAINS[key].includes(domain) || RETIRED_UNIVERSITY_DOMAINS[key]?.includes(domain)) ?? null
  )
}

/** "@torontomu.ca or @ryerson.ca", for error messages. */
export function universityDomainsText(university: University) {
  const domains = UNIVERSITY_EMAIL_DOMAINS[university].map((domain) => `@${domain}`)
  return domains.length > 1 ? `${domains.slice(0, -1).join(', ')} or ${domains[domains.length - 1]}` : domains[0]
}

export const UNIVERSITY_LABELS: Record<University, string> = {
  UOFT: 'University of Toronto',
  TMU: 'Toronto Metropolitan University',
  LAURIER: 'Wilfrid Laurier University',
  YORK: 'York University',
  ONTARIO_TECH: 'Ontario Tech University',
  MCMASTER: 'McMaster University',
  WATERLOO: 'University of Waterloo',
  GUELPH: 'University of Guelph',
}

// Short display names for compact UI (e.g. the sign-up universities card).
export const UNIVERSITY_SHORT_LABELS: Record<University, string> = {
  UOFT: 'UofT',
  TMU: 'TMU',
  LAURIER: 'Laurier',
  YORK: 'York',
  ONTARIO_TECH: 'Ontario Tech',
  MCMASTER: 'McMaster',
  WATERLOO: 'Waterloo',
  GUELPH: 'Guelph',
}

// Each school's campuses, for listings picked up "On campus" or brought to
// campus. Pickup is campus-level only (owner decisions 2026-12-10): the exact
// spot is sorted out in messages, so a campus's point only places the listing
// for distance sorting and the map, and the listings_public_location trigger
// still moves it 200-500 m. The first campus is the school's main one, used
// for listings from before campuses were picked. A campus id is stored on the
// listing (Listing.campusSite), so never rename one; add new ones freely.
export interface UniversityCampus {
  /** Stored on listings; unique within its school. */
  id: string
  /** Badge text, e.g. "UTM". */
  short: string
  /** e.g. "Mississauga" — the picker's caption. */
  name: string
  latitude: number
  longitude: number
  city: string
  /** Shown to the owner as the listing's pickup address. */
  address: string
}

export const UNIVERSITY_CAMPUSES: Record<University, readonly UniversityCampus[]> = {
  UOFT: [
    { id: 'UTSG', short: 'UTSG', name: 'St. George', latitude: 43.6629, longitude: -79.3957, city: 'Toronto', address: 'University of Toronto, St. George campus' },
    { id: 'UTM', short: 'UTM', name: 'Mississauga', latitude: 43.5483, longitude: -79.6627, city: 'Mississauga', address: 'University of Toronto Mississauga' },
    { id: 'UTSC', short: 'UTSC', name: 'Scarborough', latitude: 43.7845, longitude: -79.1871, city: 'Toronto', address: 'University of Toronto Scarborough' },
  ],
  TMU: [{ id: 'MAIN', short: 'TMU', name: 'Downtown', latitude: 43.6577, longitude: -79.3788, city: 'Toronto', address: 'Toronto Metropolitan University' }],
  LAURIER: [
    { id: 'WATERLOO', short: 'Laurier Waterloo', name: 'Waterloo', latitude: 43.4738, longitude: -80.5275, city: 'Waterloo', address: 'Wilfrid Laurier University, Waterloo campus' },
    { id: 'BRANTFORD', short: 'Laurier Brantford', name: 'Brantford', latitude: 43.1395, longitude: -80.2645, city: 'Brantford', address: 'Wilfrid Laurier University, Brantford campus' },
  ],
  YORK: [
    { id: 'KEELE', short: 'York Keele', name: 'Keele', latitude: 43.7735, longitude: -79.5019, city: 'Toronto', address: 'York University, Keele campus' },
    { id: 'GLENDON', short: 'Glendon', name: 'Glendon', latitude: 43.7276, longitude: -79.3784, city: 'Toronto', address: 'York University, Glendon campus' },
    { id: 'MARKHAM', short: 'York Markham', name: 'Markham', latitude: 43.8566, longitude: -79.3127, city: 'Markham', address: 'York University, Markham campus' },
  ],
  ONTARIO_TECH: [
    { id: 'NORTH', short: 'Ontario Tech North', name: 'North Oshawa', latitude: 43.9448, longitude: -78.8965, city: 'Oshawa', address: 'Ontario Tech University, North Oshawa campus' },
    { id: 'DOWNTOWN', short: 'Ontario Tech Downtown', name: 'Downtown Oshawa', latitude: 43.8971, longitude: -78.862, city: 'Oshawa', address: 'Ontario Tech University, Downtown Oshawa campus' },
  ],
  MCMASTER: [{ id: 'MAIN', short: 'McMaster', name: 'Main campus', latitude: 43.2609, longitude: -79.9192, city: 'Hamilton', address: 'McMaster University' }],
  WATERLOO: [{ id: 'MAIN', short: 'Waterloo', name: 'Main campus', latitude: 43.4723, longitude: -80.5449, city: 'Waterloo', address: 'University of Waterloo' }],
  GUELPH: [{ id: 'MAIN', short: 'Guelph', name: 'Main campus', latitude: 43.5327, longitude: -80.2262, city: 'Guelph', address: 'University of Guelph' }],
}

/** The school's campus with this id; with no (or an unknown) id, its main campus. */
export function campusOf(university: University, campusId?: string | null): UniversityCampus {
  const campuses = UNIVERSITY_CAMPUSES[university]
  return campuses.find((campus) => campus.id === campusId) ?? campuses[0]
}

/** True when campusId is one of the school's campuses. */
export function isCampusOf(university: University, campusId: string): boolean {
  return UNIVERSITY_CAMPUSES[university].some((campus) => campus.id === campusId)
}

/** Badge text for a listing's campus: the campus ("UTM") where the school has
 *  several, else the school ("TMU"). */
export function campusShortLabel(university: University, campusId?: string | null): string {
  return UNIVERSITY_CAMPUSES[university].length > 1 ? campusOf(university, campusId).short : UNIVERSITY_SHORT_LABELS[university]
}
