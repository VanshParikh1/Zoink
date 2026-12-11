// Links that people share out of the app.
//
// A custom-scheme link (zoink://listing/<id>) isn't tappable in iMessage,
// WhatsApp or Instagram, so a shared listing points at a small page on the
// website instead (landing/listing.html). That page opens the listing in the
// app when it's installed, and otherwise offers the App Store.

export const WEBSITE_URL = 'https://zoink.vercel.app'
export const APP_STORE_URL = 'https://apps.apple.com/ca/app/id6796438083'

export function listingShareUrl(listingId: string) {
  return `${WEBSITE_URL}/listing.html?id=${encodeURIComponent(listingId)}`
}

export function listingShareMessage(listing: { id: string; title: string; dailyPrice: number | string; city?: string | null }) {
  const price = Number(listing.dailyPrice)
  const priceText = Number.isFinite(price) ? `$${price.toFixed(2)}/day` : null
  const details = [priceText, listing.city ? `in ${listing.city}` : null].filter(Boolean).join(' ')
  const line = `Check out "${listing.title}" on Zoink${details ? `: ${details}` : ''}`
  return `${line}\n${listingShareUrl(listing.id)}`
}
