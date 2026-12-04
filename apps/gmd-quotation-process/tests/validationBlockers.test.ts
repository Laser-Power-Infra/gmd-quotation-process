import test from 'node:test'
import assert from 'node:assert/strict'
import { validationBlockers } from '../lib/validationBlockers.js'

const ok = { itemName: 'BFV 200', itemType: 'BUTTERFLY VALVE', moc: 'DI', size: '200', pnRating: 'PN-10', cost: 1000, vaPercent: 30, quotedRate: '1300', contractReviewRate: '1300' }
const ctx = { sent: false, hasImage: true, previousRate: null as number | null }
const run = (extra = {}, c = {}) => validationBlockers({ ...ok, ...extra }, { ...ctx, ...c })

test('clean item has no blockers', () => assert.deepEqual(run(), []))

test('rule 1: blank name or details are named', () => {
  assert.match(run({ itemName: ' ' })[0], /item name blank/)
  assert.match(run({ moc: '', pnRating: null })[0], /MOC, PN blank/)
  assert.match(run({ size: 'UNKNOWN' })[0], /size blank/)
})

test('rule 3: VA below minimum (BFV 200 at 6.5%)', () => {
  assert.equal(run({ vaPercent: 6.5, quotedRate: '1065', contractReviewRate: '1065' }).length, 1)
  assert.equal(run({ itemType: 'TPAV', vaPercent: 19.32, quotedRate: '1193.2', contractReviewRate: '1193.2' }).length, 1)
})

test('rule 4: above previous rate blocks on unsent, not when sent or when minimum VA forces it', () => {
  assert.match(run({}, { previousRate: 1200 })[0], /previous rate/)
  assert.deepEqual(run({}, { previousRate: 1200, sent: true }), [])
  assert.deepEqual(run({ vaPercent: 20, quotedRate: '1200', contractReviewRate: '1300' }, { previousRate: 1100 }), [])
  assert.deepEqual(run({}, { previousRate: 1300 }), [])
})

test('rule 5: no image blocks', () => assert.deepEqual(run({}, { hasImage: false }), ['no item image']))
