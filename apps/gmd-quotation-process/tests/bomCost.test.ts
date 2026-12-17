import test from 'node:test'
import assert from 'node:assert/strict'
import { bomCost, bomLineChange, type BomBook } from '../lib/bomCost.js'
import { planLineUpdates } from '../lib/productCost/quotationLines.js'

const book = (boms: [string, string, [string, number | null][]][], rm: Record<string, number>, item: Record<string, number> = {}): BomBook => ({
  boms: boms.map(([bomId, itemCode, parts]) => ({ bomId, itemCode, parts: parts.map(([code, qty]) => ({ code, qty })) })),
  rm: new Map(Object.entries(rm)), item: new Map(Object.entries(item)),
})
const tpav: [string, string, [string, number | null][]] = ['B1', 'TPAV100', [['AIRVALVE', 1], ['SLUICE', 1]]]

test('TPAV with sluice valve: both parts are added, not the first one only', () => {
  assert.deepEqual(bomCost('B1', book([tpav], { AIRVALVE: 10000, SLUICE: 6000 })), { cost: 16000, missing: [] })
})
test('a part with no rate leaves the cost blank and is named', () => {
  assert.deepEqual(bomCost('B1', book([tpav], { AIRVALVE: 10000 })), { cost: null, missing: ['SLUICE'] })
})
test('qty per unit counts; missing qty is 1 only on a one-part BOM', () => {
  assert.equal(bomCost('B', book([['B', 'X', [['BODY', 1], ['BUSH', 2.5]]]], { BODY: 100, BUSH: 10 })).cost, 125)
  assert.equal(bomCost('B', book([['B', 'X', [['BODY', null]]]], { BODY: 100 })).cost, 100)
  assert.deepEqual(bomCost('B', book([['B', 'X', [['BODY', 1], ['BUSH', null]]]], { BODY: 100, BUSH: 10 })).missing, ['BUSH (qty)'])
})
test('a finished item used as a part takes its own latest open BOM before its stored cost; a loop ends blank', () => {
  const b = book([['B1', 'KIT', [['FG', 1], ['SLUICE', 1]]], ['B9', 'FG', [['OLD', 1]]], ['B11', 'FG', [['NEW', 2]]]], { SLUICE: 6000, OLD: 1, NEW: 700 }, { FG: 99 })
  assert.equal(bomCost('B1', b).cost, 7400)
  assert.equal(bomCost('L', book([['L', 'A', [['A', 1]]]], {})).cost, null)
  assert.equal(bomCost('NOPE', b).cost, null)
})
test('actuator lines are left out of an actuated item', () => {
  const b = book([['B', 'BFV', [['ACT', 1], ['VALVE', 1]]]], { ACT: 71025, VALVE: 30000 })
  assert.equal(bomCost('B', b, new Set(['ACT'])).cost, 30000)
  assert.equal(bomCost('B', b).cost, 101025)
})
test('RM price change on the second part moves the line to the new BOM total', () => {
  const b = book([tpav], { AIRVALVE: 10000, SLUICE: 7000 })
  const ch = bomLineChange('B1', 'AIRVALVE', b, [{ code: 'SLUICE', oldCost: 6000 }])!
  assert.deepEqual([ch.oldCost, ch.newCost, ch.oldPartCost], [16000, 17000, 10000])
  const line = (id: string, productCost: number | null) => ({ id, docket: '1', itemName: 'x', bomId: 'B1', costRefCode: null, rmItemCode: 'AIRVALVE', parentItemId: null, productCost, bareValveCost: null, actuatorTotal: null, actuated: false })
  const p = planLineUpdates([line('sum', 16000), line('part', 10000), line('blank', null), line('typed', 12345)], [{ code: 'SLUICE', oldCost: 6000, newCost: 7000 }], new Map(['sum', 'part', 'blank', 'typed'].map((i) => [i, ch])))
  assert.deepEqual(p.map((x) => [x.id, x.action, x.newCost]), [['sum', 'UPDATE', 17000], ['part', 'UPDATE', 17000], ['blank', 'UPDATE', 17000], ['typed', 'LEFT', 17000]])
  assert.equal(bomLineChange('B1', 'AIRVALVE', b, [{ code: 'OTHER', oldCost: 1 }]), null)
})
