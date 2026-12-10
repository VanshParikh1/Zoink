import test from 'node:test'
import assert from 'node:assert/strict'
import { CreateListingSchema, UpdateListingSchema } from './listing.schema'

const LISTING_ID = '6f1c2b3a-4d5e-4f60-8a71-92b3c4d5e6f7'

function create(dailyPrice: number) {
  return CreateListingSchema.safeParse({
    body: { title: 'Drill', description: 'Cordless', category: 'Tools', dailyPrice, latitude: 43.66, longitude: -79.39, city: 'Toronto' },
  })
}

test('a listing costs at least $5 a day, on create and on edit', () => {
  assert.equal(create(4.99).success, false)
  assert.match(JSON.stringify(create(4.99).error?.issues), /at least 5/)
  assert.equal(create(5).success, true, JSON.stringify(create(5).error?.issues))

  const edit = (dailyPrice: number) => UpdateListingSchema.safeParse({ params: { id: LISTING_ID }, body: { dailyPrice } })
  assert.equal(edit(1).success, false)
  assert.equal(edit(5).success, true)
})

test('an "On campus" listing needs no location of its own; any other listing does', () => {
  const body = { title: 'Drill', description: 'Cordless', category: 'Tools', dailyPrice: 10 }
  assert.equal(CreateListingSchema.safeParse({ body: { ...body, pickupOnCampus: true } }).success, true)
  const noLocation = CreateListingSchema.safeParse({ body })
  assert.equal(noLocation.success, false)
  assert.match(JSON.stringify(noLocation.error?.issues), /latitude is required/)
})

test('"Can also meet on campus" only goes with an own-area pickup', () => {
  const body = { title: 'Drill', description: 'Cordless', category: 'Tools', dailyPrice: 10, latitude: 43.66, longitude: -79.39, city: 'Toronto' }
  assert.equal(CreateListingSchema.safeParse({ body: { ...body, meetsOnCampus: true } }).success, true)
  assert.equal(CreateListingSchema.safeParse({ body: { ...body, pickupOnCampus: true, meetsOnCampus: true } }).success, false)
  const edit = UpdateListingSchema.safeParse({ params: { id: LISTING_ID }, body: { pickupOnCampus: true, meetsOnCampus: true } })
  assert.equal(edit.success, false)
})
