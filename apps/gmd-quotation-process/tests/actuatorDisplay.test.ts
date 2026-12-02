// Actuator facts shared by the dashboard chip, offer PDF and Excel (Puja 28 Nov): make, model, selling price, functions, PT.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import { ACT_FUNCTIONS as F, ACT_PRICE, actuatorFacts } from '../lib/actuatorDisplay.js'
import { offerActuatorLine } from '../lib/offerActuatorLine.js'
import { buildOfferXlsx } from '../lib/offerXlsx.js'
import { CUSTOMER_MAKES } from '../lib/actuatorSelect.js'

const SEL = { status: 'OK', topFlange: 'F16', act: { source: 'auma', make: 'AUMA', model: 'SA 12', rpm: 63 }, gb: null }
const bfv = (o: object = {}, bd: object = {}) => ({
  operationType: 'ACT+GB', itemType: 'BUTTERFLY VALVE', itemName: 'BFV DN500 PN16', size: 'DN500', cost: 300000,
  actuatorBreakdown: { selection: SEL, actCost: 100000, ...bd }, ...o,
})
const lines = (it: Parameters<typeof offerActuatorLine>[0]) => offerActuatorLine(it)!.split('\n')

test('price: selling portion of the actuator, per unit (x 1.05), under the actuator line', () => {
  const f = actuatorFacts(bfv())!
  assert.equal(f.price, 105000)
  assert.equal(f.priceText, 'Rs 1,05,000')
  assert.deepEqual(lines(bfv()).slice(0, 3), ['Actuator: AUMA SA 12 @63 rpm | Top flange: F16', 'Actuator price (included in rate): Rs 1,05,000 per unit', F.partTurn])
})

test('DN800 and above: x 1.10', () => {
  assert.equal(actuatorFacts(bfv({ size: 'DN800' }))!.price, 110000)
  assert.equal(actuatorFacts(bfv({ size: 'DN750' }))!.price, 105000)
})

test('ACTUATOR-only line: whole cost is the actuator; gearbox-only line prints the gearbox and a price', () => {
  assert.equal(actuatorFacts({ ...bfv(), itemType: 'ACTUATOR', cost: 60000 })!.price, 63000)
  const gbOnly = actuatorFacts(bfv({ actCode: null, gbCode: 'GB-VI-SGB600', actuatorBreakdown: { selection: { status: 'OK', act: null, gb: { source: 'viral', model: 'SGB-600' } }, actCost: 20000 } }))!
  assert.equal(gbOnly.act, null)
  assert.equal(gbOnly.gb, 'Viral SGB-600')
  assert.equal(gbOnly.price, 21000)
})

test('no price: pending, refer OEM, typed by hand, or no cost', () => {
  assert.equal(actuatorFacts(bfv({}, { pending: ['ACT-AU-SA12 price'] }))!.price, null)
  assert.equal(actuatorFacts(bfv({}, { pending: ['x'] }))!.pendingFirst, 'x')
  assert.equal(actuatorFacts(bfv({}, { selection: { ...SEL, status: 'OEM RFQ', act: null } }))!.price, null)
  assert.equal(actuatorFacts(bfv({}, { manualTotal: 5000 }))!.price, null)
  assert.equal(actuatorFacts(bfv({ cost: null }))!.price, null)
  assert.doesNotMatch(lines(bfv({ cost: null })).join('\n'), /price/i)
  assert.match(lines(bfv({}, { selection: { ...SEL, status: 'OEM RFQ', act: null } }))[0], /to be confirmed by OEM/)
})

test('price line can be switched off in one place', () => {
  ACT_PRICE.show = false
  try { assert.doesNotMatch(lines(bfv()).join('\n'), /Actuator price/) } finally { ACT_PRICE.show = true }
})

test('PT: the line choice wins over the item text; blank = text rule; handwheel always last', () => {
  const sluice = { itemType: 'SLUICE VALVE-METAL SEATED' }
  assert.equal(lines(bfv({ ...sluice, itemName: 'SLUICE with PT', actPt: false })).includes(F.pt), false)
  assert.equal(lines(bfv({ ...sluice, itemName: 'SLUICE', actPt: true })).includes(F.pt), true)
  assert.equal(lines(bfv({ ...sluice, itemName: 'SLUICE with PT', actPt: null })).includes(F.pt), true)
  assert.equal(lines(bfv({ ...sluice, itemName: 'SLUICE' })).at(-1), F.handwheel)
  // The price does not move with PT.
  assert.equal(actuatorFacts(bfv({ actPt: true }))!.price, actuatorFacts(bfv({ actPt: false }))!.price)
})

test('Kalpataru: AUMA only; two lines with PT on / off print different offer text', () => {
  assert.deepEqual(CUSTOMER_MAKES.map((c) => [c.party.test('KALPATARU PROJECTS INTERNATIONAL LIMITED'), c.makes]), [[true, ['AUMA']]])
  const withPt = offerActuatorLine(bfv({ actPt: true }))
  const without = offerActuatorLine(bfv({ actPt: false }))
  assert.notEqual(withPt, without)
  assert.match(withPt!, /Position transmitter/)
  assert.doesNotMatch(without!, /Position transmitter/)
})

test('Excel annexure carries the price line', () => {
  const name = ['OUR ITEM', offerActuatorLine(bfv())].join('\n')
  const data = {
    docketNo: 'GMD/1', state: 'WB', partyName: 'P', subject: 's', price: 'p', paymentTerms: 'x', inspection: 'i', warranty: 'w', approval: 'a',
    deliveryDestination: 'WB', totalItemwiseValue: 0,
    items: [{ slNo: 1, itemName: 'party', partyItemName: name, quantity: 1, quotationRate: 100, quotedRateGst: 118, totalValue: 118, unit: 'Nos.' as const, deliverySchedule: '2-3 weeks', imageRowspan: 0, nameRowspan: 1 }],
  }
  const wb = XLSX.read(buildOfferXlsx(data), { type: 'buffer' })
  assert.match(String(wb.Sheets['Annexure-A'][XLSX.utils.encode_cell({ r: 2, c: 2 })].v), /Actuator price \(included in rate\): Rs 1,05,000 per unit/)
})
