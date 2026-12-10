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
}

// Each school's main campus, for listings picked up "On campus". Pickup is
// school-level only (owner decision 2026-12-10): the exact spot is sorted out
// in messages, so this point only places the listing for distance sorting and
// the map, and the listings_public_location trigger still moves it 200-500 m.
export interface UniversityCampus {
  latitude: number
  longitude: number
  city: string
  /** Shown as the listing's pickup address, e.g. "University of Toronto, St. George campus". */
  address: string
}

export const UNIVERSITY_CAMPUSES: Record<University, UniversityCampus> = {
  UOFT: { latitude: 43.6629, longitude: -79.3957, city: 'Toronto', address: 'University of Toronto, St. George campus' },
  TMU: { latitude: 43.6577, longitude: -79.3788, city: 'Toronto', address: 'Toronto Metropolitan University' },
  LAURIER: { latitude: 43.4738, longitude: -80.5275, city: 'Waterloo', address: 'Wilfrid Laurier University, Waterloo campus' },
  YORK: { latitude: 43.7735, longitude: -79.5019, city: 'Toronto', address: 'York University, Keele campus' },
  ONTARIO_TECH: { latitude: 43.9448, longitude: -78.8965, city: 'Oshawa', address: 'Ontario Tech University, North Oshawa campus' },
  MCMASTER: { latitude: 43.2609, longitude: -79.9192, city: 'Hamilton', address: 'McMaster University' },
  WATERLOO: { latitude: 43.4723, longitude: -80.5449, city: 'Waterloo', address: 'University of Waterloo' },
}
