/**
 * Integration Tests — campus pickup on listings
 * =============================================
 * A lender picks "On campus" (the listing takes their school's campus as its
 * location, no location of its own needed) or "My area" with an optional
 * "Can also meet on campus". Renters see which on every listing, and Browse's
 * "Campus pickup only" filter shows listings on, or brought to, their campus.
 */

import test, { beforeEach, after, describe } from 'node:test'
import assert from 'node:assert/strict'
import supertest from 'supertest'
import { truncateAllTables, createTestUser, createTestListing, getTestPrisma, disconnectTestPrisma, getApp } from './setup'
import { UNIVERSITY_CAMPUSES } from '@zoink/shared'

const UTSG = UNIVERSITY_CAMPUSES.UOFT[0]
const UTM = UNIVERSITY_CAMPUSES.UOFT.find((campus) => campus.id === 'UTM')!

let uoftLender: { id: string; token: string }
let tmuLender: { id: string; token: string }
let uoftRenter: { id: string; token: string }

const BASE = { title: 'Tripod', description: 'Sturdy aluminium tripod', category: 'Electronics', dailyPrice: 8 }
const AREA = { latitude: 43.65, longitude: -79.4, city: 'Toronto' }

beforeEach(async () => {
  await truncateAllTables()
  uoftLender = await createTestUser({ email: `lender_${Date.now()}@mail.utoronto.ca` })
  tmuLender = await createTestUser({ email: `tmu_${Date.now()}@torontomu.ca` })
  uoftRenter = await createTestUser({ email: `renter_${Date.now()}@mail.utoronto.ca` })
})

after(async () => {
  await disconnectTestPrisma()
})

const post = (token: string, body: object) => supertest(getApp()).post('/listings').set('Authorization', `Bearer ${token}`).send(body)
const patch = (token: string, id: string, body: object) =>
  supertest(getApp()).patch(`/listings/${id}`).set('Authorization', `Bearer ${token}`).send(body)
const get = (token: string, path: string) => supertest(getApp()).get(path).set('Authorization', `Bearer ${token}`)

describe('creating a listing', () => {
  test('"On campus" takes the lender\'s campus as its location, with no location sent', async () => {
    const res = await post(uoftLender.token, { ...BASE, pickupOnCampus: true })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    const campus = UTSG
    assert.equal(res.body.pickupOnCampus, true)
    assert.equal(res.body.meetsOnCampus, false)
    assert.equal(res.body.campus, 'UOFT')
    assert.equal(res.body.latitude, campus.latitude)
    assert.equal(res.body.longitude, campus.longitude)
    assert.equal(res.body.city, campus.city)
    assert.equal(res.body.address, campus.address)
    assert.equal(res.body.campusSite, 'UTSG', 'no campus picked = the main one')
  })

  test('a picked campus (UTM) gives the listing that campus\'s location', async () => {
    const res = await post(uoftLender.token, { ...BASE, pickupOnCampus: true, campusSite: 'UTM' })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    assert.equal(res.body.campusSite, 'UTM')
    assert.equal(res.body.latitude, UTM.latitude)
    assert.equal(res.body.city, UTM.city)
  })

  test('a campus from another school is refused', async () => {
    const res = await post(uoftLender.token, { ...BASE, pickupOnCampus: true, campusSite: 'GLENDON' })
    assert.equal(res.status, 400)
  })

  test('"On campus" ignores a location sent with it', async () => {
    const res = await post(uoftLender.token, { ...BASE, ...AREA, pickupOnCampus: true })
    assert.equal(res.status, 201)
    assert.equal(res.body.latitude, UTSG.latitude)
  })

  test('"My area" with "Can also meet on campus" keeps its own location', async () => {
    const res = await post(uoftLender.token, { ...BASE, ...AREA, meetsOnCampus: true })
    assert.equal(res.status, 201)
    assert.equal(res.body.pickupOnCampus, false)
    assert.equal(res.body.meetsOnCampus, true)
    assert.equal(res.body.campus, 'UOFT')
    assert.equal(res.body.latitude, AREA.latitude)
  })

  test('a listing from an older app (no campus fields) is an own-area pickup', async () => {
    const res = await post(uoftLender.token, { ...BASE, ...AREA })
    assert.equal(res.status, 201)
    assert.equal(res.body.pickupOnCampus, false)
    assert.equal(res.body.meetsOnCampus, false)
    assert.equal(res.body.campus, null)
  })

  test('campus pickup needs a known school', async () => {
    const noSchool = await createTestUser()
    const res = await post(noSchool.token, { ...BASE, pickupOnCampus: true })
    assert.equal(res.status, 400)
    assert.match(res.body.error ?? JSON.stringify(res.body), /campus/i)
  })

  test('"My area" still needs a location', async () => {
    const res = await post(uoftLender.token, { ...BASE })
    assert.equal(res.status, 400)
  })
})

describe('editing a listing', () => {
  test('moving onto campus sets the campus location; moving off needs a new spot', async () => {
    const id = (await post(uoftLender.token, { ...BASE, ...AREA })).body.id

    const on = await patch(uoftLender.token, id, { pickupOnCampus: true })
    assert.equal(on.status, 200, JSON.stringify(on.body))
    assert.equal(on.body.latitude, UTSG.latitude)
    assert.equal(on.body.campus, 'UOFT')

    // A plain edit leaves it on campus, whatever location is sent.
    const plain = await patch(uoftLender.token, id, { title: 'Big tripod', latitude: 1, longitude: 1, city: 'Elsewhere' })
    assert.equal(plain.status, 200)
    assert.equal(plain.body.latitude, UTSG.latitude)
    assert.equal(plain.body.city, UTSG.city)

    const offNoSpot = await patch(uoftLender.token, id, { pickupOnCampus: false })
    assert.equal(offNoSpot.status, 400)

    const off = await patch(uoftLender.token, id, { pickupOnCampus: false, meetsOnCampus: true, ...AREA })
    assert.equal(off.status, 200, JSON.stringify(off.body))
    assert.equal(off.body.pickupOnCampus, false)
    assert.equal(off.body.meetsOnCampus, true)
    assert.equal(off.body.latitude, AREA.latitude)
    assert.equal(off.body.address, null)

    const moved = await patch(uoftLender.token, id, { campusSite: 'UTM' })
    assert.equal(moved.body.campusSite, 'UTM')
    assert.equal(moved.body.latitude, AREA.latitude, 'meeting on campus doesn\'t move the pickup spot')

    const none = await patch(uoftLender.token, id, { meetsOnCampus: false })
    assert.equal(none.body.meetsOnCampus, false)
    assert.equal(none.body.campus, null)
    assert.equal(none.body.campusSite, null)
  })
})

describe('what renters see', () => {
  test('detail and browse cards carry the campus fields; the filter shows only the renter\'s campus', async () => {
    const onCampus = (await post(uoftLender.token, { ...BASE, title: 'On campus tripod', pickupOnCampus: true })).body.id
    const meets = (await post(uoftLender.token, { ...BASE, ...AREA, title: 'Meets tripod', meetsOnCampus: true })).body.id
    const otherSchool = (await post(tmuLender.token, { ...BASE, title: 'TMU tripod', pickupOnCampus: true })).body.id
    const ownArea = (await createTestListing(uoftLender.id)).id

    const detail = await get(uoftRenter.token, `/listings/${onCampus}`)
    assert.equal(detail.body.pickupOnCampus, true)
    assert.equal(detail.body.campus, 'UOFT')
    assert.equal(detail.body.address, null, 'the address stays with the owner')

    const all = await get(uoftRenter.token, '/listings?limit=20')
    const card = all.body.items.find((item: { id: string }) => item.id === meets)
    assert.equal(card.meetsOnCampus, true)
    assert.equal(card.campus, 'UOFT')
    assert.equal(all.body.items.length, 4)

    const filtered = await get(uoftRenter.token, '/listings?limit=20&campusPickup=true')
    assert.deepEqual(filtered.body.items.map((item: { id: string }) => item.id).sort(), [onCampus, meets].sort())
    assert.ok(!filtered.body.items.some((item: { id: string }) => item.id === otherSchool || item.id === ownArea))

    // One campus of the renter's school.
    const utm = (await post(uoftLender.token, { ...BASE, title: 'UTM tripod', pickupOnCampus: true, campusSite: 'UTM' })).body.id
    const atUtm = await get(uoftRenter.token, '/listings?limit=20&campusPickup=true&campusSite=UTM')
    assert.deepEqual(atUtm.body.items.map((item: { id: string }) => item.id), [utm])
    assert.equal(atUtm.body.items[0].campusSite, 'UTM')
    const atUtsg = await get(uoftRenter.token, '/listings?limit=20&campusPickup=true&campusSite=UTSG')
    assert.equal(atUtsg.body.items.length, 2)

    // Older builds' offset pages filter the same way.
    const legacy = await get(uoftRenter.token, '/listings?offset=0&campusPickup=true')
    assert.equal(legacy.body.meta.total, 3)

    // Someone with no known school sees every campus listing.
    const noSchool = await createTestUser()
    const any = await get(noSchool.token, '/listings?limit=20&campusPickup=true')
    assert.equal(any.body.items.length, 4)
  })
})

test('existing rows default to an own-area pickup', async () => {
  const listing = await createTestListing(uoftLender.id)
  const row = await getTestPrisma().listing.findUniqueOrThrow({ where: { id: listing.id } })
  assert.equal(row.pickupOnCampus, false)
  assert.equal(row.meetsOnCampus, false)
  assert.equal(row.campus, null)
})
