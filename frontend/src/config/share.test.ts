import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listingShareMessage, listingShareUrl } from './share'

test('share link opens the listing page on the website', () => {
  assert.equal(listingShareUrl('abc-123'), 'https://zoink.vercel.app/listing.html?id=abc-123')
})

test('share message has the title, price, city and a tappable link', () => {
  assert.equal(
    listingShareMessage({ id: 'l1', title: 'Canon R50', dailyPrice: '25', city: 'Toronto' }),
    'Check out "Canon R50" on Zoink: $25.00/day in Toronto\nhttps://zoink.vercel.app/listing.html?id=l1'
  )
})

test('share message still works without a city', () => {
  assert.equal(
    listingShareMessage({ id: 'l1', title: 'Tent', dailyPrice: 10, city: null }),
    'Check out "Tent" on Zoink: $10.00/day\nhttps://zoink.vercel.app/listing.html?id=l1'
  )
})
