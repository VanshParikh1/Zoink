import test from 'node:test'
import assert from 'node:assert/strict'
import { bookingCharge, quoteCharge, renterPriceRows, SERVICE_FEE_INFO, totalRow } from './renterPricing'

test('a $40 rental shows Rental $40.00, Service fee $3.00, Total $43.00', () => {
  const charge = quoteCharge(20, 2)
  assert.deepEqual(charge, { rental: 40, serviceFee: 3, total: 43 })
  const rows = renterPriceRows(charge)
  assert.deepEqual(
    rows.map((r) => [r.label, r.value]),
    [
      ['Rental', '$40.00'],
      ['Service fee', '$3.00'],
    ]
  )
  assert.deepEqual(totalRow(charge), { label: 'Total', value: '$43.00' })
})

test('the service fee row carries its info note', () => {
  const [, fee] = renterPriceRows(quoteCharge(5, 1))
  assert.equal(fee.info, SERVICE_FEE_INFO)
  assert.equal(SERVICE_FEE_INFO, 'Covers secure payments, deposit holds, verified students and dispute support.')
  assert.equal(fee.value, '$1.00', 'the $1 minimum')
})

test('a booking total is its snapshotted rental + service fee, to the cent', () => {
  assert.deepEqual(bookingCharge({ totalPrice: 40, renterFee: 3, insuranceFee: 0 }), { rental: 40, serviceFee: 3, total: 43 })
  // 0.1 + 0.2-style float sums don't leak into the total.
  assert.equal(bookingCharge({ totalPrice: 20.1, renterFee: 1.51, insuranceFee: 0 }).total, 21.61)
  // A booking requested before the fee existed has none.
  assert.equal(bookingCharge({ totalPrice: 40, renterFee: 0, insuranceFee: 0 }).total, 40)
})

test('a booking from a server that predates the fee shows no fee, not NaN', () => {
  assert.deepEqual(bookingCharge({ totalPrice: 40, insuranceFee: 0 }), { rental: 40, serviceFee: 0, total: 40 })
})

test('a booking charged with the old sales tax shows what was charged, with no tax line', () => {
  // $40 rental, no fee, $5.20 HST charged before tax was dropped.
  const charge = bookingCharge({ totalPrice: 40, renterFee: 0, insuranceFee: 0, chargedTotal: 45.2 })
  assert.deepEqual(charge, { rental: 40, serviceFee: 0, total: 45.2 })
  assert.deepEqual(renterPriceRows(charge).map((row) => row.label), ['Rental', 'Service fee'])
})
