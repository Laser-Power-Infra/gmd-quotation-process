import test from 'node:test'
import assert from 'node:assert/strict'
import { computeCfSet, fastenerMaterial, fastenerRates, firstNumberKey, mocKey, mocKeys, pnKeys, type CfFlangeRow, type CfRates } from '../lib/cfSet.js'
import { parseRateRows } from '../lib/rateRows.js'
import { hexBoltWeightKg, hexNutWeightKg, washerWeightKg } from '../lib/technical/formulas.js'
import { evaluateCostWarnings, COST_WARNING } from '../lib/costSanity.js'

const rates: CfRates = {
  flange: { MS: 60, SS: 300 },
  fastener: { GI: 80, SS: 250 },
  gasket: { RUBBER: 150, CAF: 400 },
  machining: { '150-300': 25 },
}
const densities = new Map([['MILD STEEL', 7.85]])

const row = (over: Partial<CfFlangeRow>): CfFlangeRow => ({
  rowIndex: 1, size: '100', moc: 'MS', pnRatingClass: 'PN10', standards: 'IS 1538',
  idMm: '100', odMm: '220', pcdMm: '180', noOfHoleNos: '8', holeDia: '18', thicknessOfFlange: '20',
  totalWeightKg: '2.89', ...over,
})
const dn100 = row({})
const dn200 = row({ rowIndex: 2, size: '200', idMm: '200', odMm: '340', pcdMm: '295', holeDia: '22', thicknessOfFlange: '24', totalWeightKg: '' })
const dn300 = row({ rowIndex: 3, size: '300', idMm: '300', odMm: '445', pcdMm: '400', noOfHoleNos: '12', holeDia: '22', thicknessOfFlange: '26', totalWeightKg: '9.5' })
const master = [dn100, dn200, dn300]

const valve = (size: string, others: string[] = ['flange'], over: Record<string, unknown> = {}) => ({
  size, pnRating: 'PN10', moc: 'DUCTILE IRON/CAST IRON', itemType: 'SLUICE VALVE-RESILIENT-NON-RISING',
  itemName: `CI sluice valve DN${size} PN10`, others, ...over,
})
const gasketKg = (id: number, pcd: number, hole: number) => (Math.PI / 4) * ((pcd - hole) ** 2 - id ** 2) * 3 * 1.5 / 1e6
const r2 = (n: number) => Number(n.toFixed(2))
/** Cost of the bolts, nuts and washers of one valve at the given rate. */
const fastenerCost = (holes: number, dia: number, len: number, rate: number, sides = 2, density = 7.85) => {
  const n = holes * sides
  return [r2(n * hexBoltWeightKg(dia, len, density)! * rate), r2(n * hexNutWeightKg(dia, density)! * rate), r2(2 * n * washerWeightKg(dia, density)! * rate)]
}

test('normalizers', () => {
  assert.equal(firstNumberKey('DN 50'), '50')
  assert.equal(firstNumberKey('PN-10/16'), '10')
  assert.equal(firstNumberKey(''), null)
  assert.equal(mocKey('C.I.'), 'CI')
  assert.equal(mocKey('Cast Iron'), 'CI')
  assert.deepEqual([...mocKeys('DUCTILE IRON/CAST IRON')], ['DI', 'CI'])
})

test('rate rows parse "KEY=rate;from=date", including keys that contain "="', () => {
  const { rates: r, dates } = parseRateRows(
    [{ value: 'MS=61.5;from=2026-11-04' }, { value: '<=100=25' }, { value: 'GI=' }, { value: 'junk' }],
    ['MS', '<=100', 'GI'],
  )
  assert.deepEqual(r, { MS: '61.5', '<=100': '25', GI: '' })
  assert.equal(dates.MS, '2026-11-04')
})

test('DN100 PN10 IS 1538: full set (acceptance)', () => {
  const res = computeCfSet(valve('100'), master, rates, densities)
  const cf = 2 * 2.89 * 60 // 346.80
  const [bolts, nuts, washers] = fastenerCost(8, 16, 60, 80) // hole 18 -> M16 x (3 x 20)
  const gaskets = 2 * gasketKg(100, 180, 18) * 150 // OD = 180-18 = 162
  assert.deepEqual(res.missing, [])
  assert.deepEqual(res.lines.map((l) => [l.part, l.qty]), [['CF', 2], ['Bolts M16x60', 16], ['Nuts', 16], ['Washers', 32], ['Gaskets', 2]])
  assert.deepEqual(res.lines.map((l) => l.cost), [r2(cf), bolts, nuts, washers, r2(gaskets)])
  assert.equal(res.total, r2(r2(cf) + bolts + nuts + washers + r2(gaskets)))
  assert.equal(res.flangeRowIndex, 1)
  assert.equal(res.standardAssumed, false)
})

test('DN200 PN10: blank master weight falls back to the ring formula', () => {
  const res = computeCfSet(valve('200'), master, rates, densities)
  const ringKg = ((Math.PI / 4) * (340 ** 2 - 200 ** 2 - 8 * 22 ** 2) * 24 * 7.85) / 1e6
  const cf = 2 * (ringKg * 60 + 25) // DN200 is in the 150-300 machining band: +25 per CF
  assert.equal(res.lines[0].cost, r2(cf))
  assert.equal(r2(res.lines[0].unitKg), r2(ringKg))
  assert.deepEqual(res.lines.slice(1, 4).map((l) => l.cost), fastenerCost(8, 20, 75, 80)) // hole 22 -> M20, 72 -> 75
  assert.deepEqual(res.missing, [])
})

test('DN300 PN10: machining band added to each CF', () => {
  const res = computeCfSet(valve('300'), master, rates, densities)
  assert.equal(res.lines[0].cost, r2(2 * (9.5 * 60 + 25))) // 2 x 595 = 1190
  assert.deepEqual(res.lines.slice(1, 4).map((l) => l.cost), fastenerCost(12, 20, 80, 80)) // 78 -> 80
})

test('partial sets: gasket only / nut and bolt only', () => {
  const g = computeCfSet(valve('100', ['gasket']), master, rates, densities)
  assert.deepEqual(g.lines.map((l) => l.part), ['Gaskets'])
  const nb = computeCfSet(valve('100', ['nut and bolt']), master, rates, densities)
  assert.deepEqual(nb.lines.map((l) => l.part), ['Bolts M16x60', 'Nuts', 'Washers'])
  assert.equal(computeCfSet(valve('100', []), master, rates, densities).lines.length, 0)
})

test('size with no master row: missing flag, no zero line', () => {
  const res = computeCfSet(valve('250'), master, rates, densities)
  assert.deepEqual(res.lines, [])
  assert.equal(res.total, 0)
  assert.equal(res.missing.length, 1)
  assert.match(res.missing[0], /no flange master row/i)
})

test('missing rate is reported, other lines still priced', () => {
  const res = computeCfSet(valve('100'), master, { ...rates, flange: {} }, densities)
  assert.deepEqual(res.lines.map((l) => l.part), ['Bolts M16x60', 'Nuts', 'Washers', 'Gaskets'])
  assert.match(res.missing.join(' '), /CF_FLANGE_RATE MS/)
})

test('wafer BFV: one double-length stud per hole, a nut and a washer at each end', () => {
  const res = computeCfSet(
    valve('100', ['flange'], { itemType: 'BUTTERFLY VALVE', itemName: 'Wafer type butterfly valve DN100 PN10' }),
    master, rates, densities,
  )
  assert.deepEqual(res.lines.slice(1, 4).map((l) => [l.part, l.qty]), [['Bolts M16x120', 8], ['Nuts', 16], ['Washers', 16]])
  assert.equal(res.lines[1].cost, r2(8 * hexBoltWeightKg(16, 120, 7.85)! * 80))
})

test('standard: PN rating -> IS 1538, class rating -> ASME B16.5; no standards text -> assumed', () => {
  const both = [dn100, row({ rowIndex: 9, pnRatingClass: '150', standards: 'ASME B16.5', totalWeightKg: '4' })]
  assert.equal(computeCfSet(valve('100'), both, rates, densities).flangeRowIndex, 1)
  const cls = computeCfSet(valve('100', ['flange'], { pnRating: 'CLASS 150' }), both, rates, densities)
  assert.equal(cls.flangeRowIndex, 9)
  const noStd = computeCfSet(valve('100'), [row({ standards: null })], rates, densities)
  assert.equal(noStd.standardAssumed, true)
  assert.equal(noStd.lines.length, 5)
  // standards exist but none is IS 1538 -> missing, not silently another standard
  const other = computeCfSet(valve('100'), [row({ standards: 'BS 4504' })], rates, densities)
  assert.equal(other.lines.length, 0)
})

test('SS valve -> SS flange; item text SS -> SS fasteners; CAF gasket', () => {
  const ssRow = row({ rowIndex: 5, moc: 'SS', totalWeightKg: '3' })
  const res = computeCfSet(
    valve('100', ['flange'], { moc: 'STAINLESS STEEL', itemName: 'SS sluice valve with SS bolts and CAF gasket DN100 PN10' }),
    [ssRow], rates, densities,
  )
  assert.equal(res.lines[0].rateKey, 'SS')
  assert.equal(res.lines[0].cost, r2(2 * 3 * 300))
  assert.equal(res.lines[1].rateKey, 'SS')
  assert.equal(res.lines[4].rateKey, 'CAF')
})

test('cost warning: CF line with missing parts is flagged, a healthy one is not', () => {
  const base = { enquiryId: 'e', itemType: 'CF SET', moc: 'MS', size: '100', productCost: 500 }
  const w = evaluateCostWarnings([
    { ...base, id: 'bad', cfSetBreakdown: { missing: ['CF_FLANGE_RATE MS'] } },
    { ...base, id: 'ok', cfSetBreakdown: { missing: [] } },
    { ...base, id: 'valve', cfSetBreakdown: null },
  ])
  assert.ok(w.get('bad')?.includes(COST_WARNING.CF_SET_INCOMPLETE))
  assert.equal(w.get('ok'), undefined)
  assert.equal(w.get('valve'), undefined)
})

test('fastener MOC: "as per IS 1538" stays GI; AS / B7 text picks AS', () => {
  const k = (itemName: string) => computeCfSet(valve('100', ['flange'], { itemName }), master, { ...rates, fastener: { GI: 80, AS: 120 } }, densities).lines[1].rateKey
  assert.equal(k('CI sluice valve DN100 PN10 flanged as per IS 1538'), 'GI')
  assert.equal(k('Sluice valve DN100 PN10 with AS bolts'), 'AS')
  assert.equal(k('Sluice valve DN100 PN10 with B7 studs'), 'AS')
})

// The live master: IS 1538 drilling exists on CI/DI rows only, PN10 and PN16 apart.
const di = (size: string, pn: string, holes: string, holeDia: string, t: string, id: string, od: string, pcd: string, rowIndex: number) =>
  row({ rowIndex, size, moc: 'DI', pnRatingClass: pn, standards: 'IS 1538 TABLE NO - 5', noOfHoleNos: holes, holeDia, thicknessOfFlange: t, idMm: id, odMm: od, pcdMm: pcd, totalWeightKg: '5' })
const live = [
  di('100', '10', '8', '19', '22', '153', '220', '180', 107), di('100', '16', '8', '19', '22', '153', '220', '180', 123),
  di('300', '16', '12', '23', '27.5', '367', '445', '400', 288), di('400', '16', '16', '28', '30', '477', '565', '513', 355),
  row({ rowIndex: 287, size: '300', moc: 'DI', pnRatingClass: '16', standards: ' IS 9523 TABLE NO- 5', noOfHoleNos: '16', holeDia: '28', thicknessOfFlange: '24.5' }),
]
const ss = { ...rates, fastener: { SS: 350, GI: 80 } }
const dn = (size: string, over: Record<string, unknown> = {}) => valve(size, ['nut and bolt'], { pnRating: 'PN-10/16', itemName: `DI sluice valve DN${size} with SS nut bolts`, ...over })

test('DI valve on PN-10/16: nut-bolts are priced from the DI row of the higher rating', () => {
  const a = computeCfSet(dn('100'), live, ss, densities)
  assert.deepEqual(a.missing, [])
  assert.equal(a.flangeRowIndex, 123)
  assert.deepEqual(a.lines.map((l) => [l.part, l.qty]), [['Bolts M16x70', 16], ['Nuts', 16], ['Washers', 32]])
  const cost = fastenerCost(8, 16, 70, 350, 2, 7.93)
  assert.equal(a.total, r2(cost.reduce((s, c) => s + c, 0)))
  assert.equal(computeCfSet(dn('300'), live, ss, densities).flangeRowIndex, 288) // no PN10 row in the master
  assert.equal(computeCfSet(dn('400'), live, ss, densities).lines[0].part, 'Bolts M24x90') // 28 mm hole is M24, not M27
})

test('IS 9523 in the enquiry picks the IS 9523 drilling', () => {
  const r = computeCfSet(dn('300', { itemName: 'DI sluice valve DN300 drilled to IS 9523 with SS bolts and nuts' }), live, ss, densities)
  assert.equal(r.flangeRowIndex, 287)
  assert.equal(r.lines[0].qty, 32)
})

test('air valve has one flange: half the set', () => {
  const r = computeCfSet(dn('100', { itemType: 'TPAV', others: ['nut and bolt', 'gasket'] }), live, ss, densities)
  assert.deepEqual(r.lines.map((l) => l.qty), [8, 8, 16, 1])
})

test('companion flange from another MOC row: own ring weight, not the DI weight', () => {
  const r = computeCfSet(valve('100', ['flange'], { pnRating: 'PN16' }), live, ss, densities)
  const ringKg = ((Math.PI / 4) * (220 ** 2 - 153 ** 2 - 8 * 19 ** 2) * 22 * 7.85) / 1e6
  assert.equal(r2(r.lines[0].unitKg), r2(ringKg))
})

test('fastener material comes from the fastener words only', () => {
  assert.equal(fastenerMaterial('DI sluice valve with SS304 nut-bolts'), 'SS')
  assert.equal(fastenerMaterial('DI valve, nut bolts (SS 304) and gasket'), 'SS')
  assert.equal(fastenerMaterial('DI sluice valve, SS spindle, with GI bolts and nuts'), 'GI')
  assert.equal(fastenerMaterial('DI sluice valve, SS 410 shaft, with nut bolts'), 'GI')
})

test('fastener rates: SS is the fastener rate, never the SS casting rate', () => {
  assert.equal(fastenerRates({ SS: '' }, { SS: '450', GI: '' }).SS, 350)
  assert.equal(fastenerRates({ SS: '365' }, { SS: '450' }).SS, 365)
  assert.equal(fastenerRates({ GI: '' }, { GI: '95' }).GI, 95)
  assert.equal(fastenerRates({}, {}).GI, undefined)
  assert.deepEqual(pnKeys('PN-10/16'), ['16', '10'])
})
