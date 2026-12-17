import test from 'node:test'
import assert from 'node:assert/strict'
import { basisIsCurrent, basisReasons, decideBasis, type BasisRun, type PastSupply } from '../lib/itemBasis.js'
import type { SpecItem, SpecRule } from '../lib/specPropose.js'
import { tooLowVsContract } from '../lib/autoQuote.js'

const item = (o: Partial<SpecItem> = {}): SpecItem => ({ id: 'a', itemName: 'Sluice Valve 300 mm PN 1.6', itemType: 'SLUICE VALVE-RESILIENT-NON-RISING', moc: 'DUCTILE IRON/CAST IRON', size: '300', pnRating: 'PN-10/16', operationType: 'STANDARD', ...o })
const past = (o: Partial<PastSupply> = {}): PastSupply => ({ itemType: 'SLUICE VALVE-METAL-RISING', moc: 'DUCTILE IRON/CAST IRON', size: '300', pn: 'PN-10/16', operation: 'STANDARD', lines: 4, ...o })
const tds: SpecRule = { valve: 'SLUICE', pn: ['PN 1.6'], sizes: [], sheet: '3', file: 'TDS.pdf', clauses: { seating: { value: 'RESILIENT', quote: 'SEATING RESILIENT' } } }
const run = (it: SpecItem, rules: SpecRule[] = [], p: PastSupply[] = []) => { const r = decideBasis([it], rules, p, 'PHED'); return { type: r.changes.find((c) => c.field === 'itemType')?.newValue ?? it.itemType, moc: r.changes.find((c) => c.field === 'moc')?.newValue, basis: r.basis.get(it.id)?.basis, notes: r.notes } }

test('1. the data sheet wins over the standard and past supply', () => {
  const r = run(item({ itemName: 'Sluice Valve 300 mm PN 1.6 as per IS 14846', itemType: 'SLUICE VALVE-METAL-NON-RISING' }), [tds], [past()])
  assert.deepEqual([r.type, r.basis], ['SLUICE VALVE-RESILIENT-NON-RISING', 'TDS'])
})
test('2. without a data sheet the standard decides', () => {
  assert.deepEqual(run(item({ itemName: 'Sluice Valve 300 mm PN 1.6 as per IS: 14846' }), [], [past({ itemType: 'SLUICE VALVE-RESILIENT-RISING' })]).type, 'SLUICE VALVE-METAL-NON-RISING')
  const c = run(item({ itemName: 'NRV 300 mm PN 1.6 IS 5312', itemType: 'CHECK VALVE', moc: null }))
  assert.deepEqual([c.moc, c.basis], ['DUCTILE IRON/CAST IRON', 'STANDARD'])
})
test('3. with neither, what was supplied to the same utility, same size first', () => {
  const r = run(item(), [], [past(), past({ itemType: 'SLUICE VALVE-RESILIENT-RISING', size: '100', lines: 50 })])
  assert.deepEqual([r.type, r.basis], ['SLUICE VALVE-METAL-RISING', 'PAST SUPPLY'])
  assert.equal(run(item(), [], [past({ pn: 'PN-20/25/30' })]).basis, 'ENQUIRY TEXT')
})
test('the seat named in the enquiry stands against the standard and past supply', () => {
  const r = run(item({ itemName: 'Resilient Seated Sluice Valve 300 mm PN 1.6 as per IS 14846' }), [], [past()])
  assert.deepEqual([r.type, r.notes.length], ['SLUICE VALVE-RESILIENT-NON-RISING', 0])
})
test('nothing to go by: a person is told, the item is not changed', () => {
  const r = run(item())
  assert.equal(r.type, 'SLUICE VALVE-RESILIENT-NON-RISING')
  assert.equal(r.notes[0].check, true)
})
test('reasons clear when the cost is changed; a new item or file makes the run due again', () => {
  const rec: BasisRun = { items: ['a'], files: ['x.pdf'], read: [], unread: ['DGWS data sheet.pdf', 'letter.pdf'], notes: [], oldCost: [{ itemId: 'a', name: 'SV', cost: '1600' }], changed: 1 }
  assert.equal(basisReasons(rec, [{ id: 'a', productCost: 1600 }]).length, 2)
  assert.equal(basisReasons(rec, [{ id: 'a', productCost: 8000 }]).length, 1)
  assert.equal(basisIsCurrent(rec, ['a'], ['x.pdf']), true)
  assert.equal(basisIsCurrent(rec, ['a', 'b'], ['x.pdf']), false)
  assert.equal(basisIsCurrent(rec, ['a'], ['x.pdf', 'y.pdf']), false)
})
test('a rate far below the contract rate is never mailed by itself', () => {
  assert.match(tooLowVsContract(6930, 90000)!, /far below/)
  assert.equal(tooLowVsContract(80000, 90000), null)
  assert.equal(tooLowVsContract(6930, null), null)
})
