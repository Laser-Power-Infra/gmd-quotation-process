import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanRules, itemPns, pnBar, proposeFromSpec, specPieces, valveOf, type SpecItem, type SpecRule } from '../lib/specPropose.js'

const TEXT = `SLUICE VALVE DATASHEET SHEET NO. : 3 RATING PN 1.0, PN 1.6
1 BODY CAST SG IRON GR. 500/7 IS: 1865
5 STEM NON-RISING TYPE* 12Cr 13
7 SEATING RESILIENT OK NOTED
8 SEAT RING, WEDGE RING, BUSH BRONZE, LTB 2
4 END CONNECTION FLANGED FLAT FACE, DRILLED AND FINISHED BOLT HOLES IS: 9523
13. GEAR OPERATION REQUIRED FOR VALVE SIZE 350 NB AND ABOVE.`
const rule = (o: Partial<SpecRule> = {}): SpecRule => ({
  valve: 'SLUICE', pn: ['PN 1.0', 'PN 1.6'], sizes: [], sheet: 'sheet 3', file: 'DS.pdf',
  clauses: {
    moc: { value: 'DI', quote: 'BODY CAST SG IRON GR. 500/7' },
    seating: { value: 'RESILIENT', quote: 'SEATING RESILIENT' },
    stem: { value: 'NON-RISING', quote: 'STEM NON-RISING TYPE' },
    gearFromMm: { value: '350', quote: 'GEAR OPERATION REQUIRED FOR VALVE SIZE 350 NB AND ABOVE' },
    drilling: { value: 'IS 9523', quote: 'DRILLED AND FINISHED BOLT HOLES IS: 9523' },
  }, ...o,
})
const item = (o: Partial<SpecItem> = {}): SpecItem => ({
  id: 'a', itemName: 'DI Sluice Valve Of PN - 1.6 MPa with Flange ends drilled as per IS: 1538,350mm', itemType: 'SLUICE VALVE-METAL-NON-RISING',
  moc: 'DUCTILE IRON/CAST IRON', size: '350', pnRating: 'PN-10/16', operationType: 'STANDARD', ...o,
})

test('seat and gearbox follow the data sheet, with the clause as the reason', () => {
  const p = proposeFromSpec([item()], cleanRules([rule()], TEXT))
  assert.deepEqual(p.changes.map((c) => [c.field, c.newValue]), [['itemType', 'SLUICE VALVE-RESILIENT-NON-RISING'], ['operationType', 'GB']])
  assert.match(p.changes[0].reason!, /DS\.pdf, sheet 3: "SEATING RESILIENT"/)
  assert.match(p.notes[0].text, /IS 9523.*IS: 1538/)
})

test('no gearbox below the size, nothing proposed when the item already matches', () => {
  const p = proposeFromSpec([item({ size: '300', itemType: 'SLUICE VALVE-RESILIENT-NON-RISING', itemName: 'Sluice Valve PN 1.6' })], [rule()])
  assert.deepEqual(p.changes, [])
  assert.deepEqual(p.notes, [])
})

test('a clause the file does not say, or whose words do not prove the value, is dropped', () => {
  const r = rule({ clauses: {
    seating: { value: 'METAL', quote: 'SEATING RESILIENT' },
    moc: { value: 'CS', quote: 'BODY CAST A 216 WCB' },
    stem: { value: 'RISING', quote: 'STEM NON-RISING TYPE' },
    gearFromMm: { value: '450', quote: 'GEAR OPERATION REQUIRED FOR VALVE SIZE 350 NB AND ABOVE' },
  } })
  assert.deepEqual(cleanRules([r], TEXT), [])
})

test('another PN has no sheet; two sheets that disagree give a note, not a change', () => {
  assert.equal(proposeFromSpec([item({ itemName: 'Sluice Valve PN 2.5', pnRating: 'PN-20/25/30' })], [rule()]).unmatched.length, 1)
  const p = proposeFromSpec([item({ size: '300' })], [rule(), rule({ clauses: { seating: { value: 'METAL', quote: 'SEATING METAL' } } })])
  assert.equal(p.changes.length, 0)
  assert.match(p.notes[0].text, /two answers for seating/)
})

test('motorised valves are proposed for checking; sizes limit a row', () => {
  const r = rule({ valve: 'BUTTERFLY', sizes: [600], clauses: { operation: { value: 'ELECTRIC', quote: 'MOTORISED' } } })
  const bfv = item({ itemType: 'BUTTERFLY VALVE', size: '600', operationType: 'GB' })
  const p = proposeFromSpec([bfv, { ...bfv, id: 'b', size: '500' }], [r])
  assert.deepEqual(p.changes.map((c) => [c.itemId, c.newValue, c.verify]), [['a', 'ACT+GB', true]])
})

test('hand wheel on one page and a gear row on another is not a contradiction', () => {
  const op = (value: string) => rule({ clauses: { operation: { value, quote: value } } })
  const mix = proposeFromSpec([item({ itemName: 'Sluice Valve PN 1.6' })], [op('GEAR'), op('MANUAL')])
  assert.deepEqual([mix.changes, mix.notes], [[], []])
  assert.equal(proposeFromSpec([item({ itemName: 'Sluice Valve PN 1.6' })], [op('GEAR')]).changes[0].newValue, 'GB')
  assert.equal(proposeFromSpec([item({ itemName: 'Sluice Valve PN 1.6', size: '80' })], [op('GEAR')]).changes.length, 0)
  // Both a motorised and a hand sheet for the size: the item name decides.
  const both = [op('ELECTRIC'), op('MANUAL')]
  assert.deepEqual(proposeFromSpec([item({ itemName: 'Motroized Sluice Valve PN 1.6' })], both).changes.map((c) => c.newValue), ['ACT'])
  const hand = proposeFromSpec([item({ itemName: 'Sluice Valve PN 1.6' })], both)
  assert.deepEqual([hand.changes, hand.notes], [[], []])
})

test('PN and valve reading', () => {
  assert.equal(pnBar('PN 1.6'), 16)
  assert.equal(pnBar('PN 25'), 25)
  assert.equal(pnBar('PN 2.5'), 25)
  assert.deepEqual(itemPns({ itemName: 'Valve', pnRating: 'PN-20/25/30' }), [20, 25, 30])
  assert.deepEqual(itemPns({ itemName: 'Valve', pnRating: 'CLASS-300#/PN-40' }), [40])
  assert.equal(valveOf({ itemName: '', itemType: 'TPAV' }), 'AIR')
  assert.equal(valveOf({ itemName: 'x sluice valve', itemType: 'CF SET' }), 'OTHER')
  assert.equal(valveOf({ itemName: '', itemType: 'SLUICE GATE' }), 'OTHER')
})

test('only the parts of a file that describe a valve go to the AI', () => {
  assert.equal(specPieces('terms and conditions of payment '.repeat(400)).length, 0)
  assert.equal(specPieces(TEXT).length, 1)
  const summary = 'Manual Sluice Valve 300 PN16 REFER SHEET - 3\nManual Sluice Valve 300 PN25 REFER SHEET - 4'
  const pieces = specPieces([summary, TEXT, TEXT].join('\f'), TEXT.length + 10)
  assert.equal(pieces.length, 2)
  assert.ok(pieces.every((p) => p.startsWith('Manual Sluice Valve 300 PN16')))
})

test('the same drilling standard written two ways is one answer', () => {
  const d = (value: string) => rule({ clauses: { drilling: { value, quote: value } } })
  const p = proposeFromSpec([item()], [d('IS: 9523'), d('IS 9523')])
  assert.equal(p.notes.length, 1)
  assert.match(p.notes[0].text, /asks for IS 9523, the item name says IS: 1538/)
})
