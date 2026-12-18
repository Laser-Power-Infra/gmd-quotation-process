import test from 'node:test'
import assert from 'node:assert/strict'
import { attrsOf, rmAttrs, sameItem, parsePn, parseStd } from '../lib/productCost/attrs.js'
import { bandAmount, colIndex, colLetter, parseColumns, validateSetting, withDefaults } from '../lib/productCost/settings.js'
import { chooseQuote, isExcluded, planProductCost, priceQuote, type ActuatorPricer, type RawQuote, type RmIn, type Usage } from '../lib/productCost/engine.js'
import { parseRate, parseSource } from '../lib/productCost/sources.js'

const S = (o: Record<string, string> = {}) => withDefaults({ USD_INR_RBI: '85', SCOPE_ALL_ITEMS: '0', ...o })
const d = (s: string) => new Date(s)
const q = (o: Partial<RawQuote> = {}): RawQuote => ({ source: 'CV', row: 2, code: 'RSV000100', desc: '', attrs: null, rate: 1000, currency: 'INR', supplier: 'ABC', offerNo: '', date: d('2026-10-01'), ...o })
const rm = (code: string, name: string, cost: number | null = null, o: Partial<RmIn> = {}): RmIn => ({ code, itemNameAuto: name, cost, usd: null, ...o })
const noAct: ActuatorPricer = () => ({ parts: [], pending: ['no actuator'], flags: [] })
const plan = (quotes: RawQuote[], rms: RmIn[], o: { usage?: Map<string, Usage>; s?: Record<string, string>; pricer?: ActuatorPricer; bom?: string[] } = {}) =>
  planProductCost({ quotes, rms, usage: o.usage ?? new Map(), settings: S(o.s), pricer: o.pricer ?? noAct, bomCodes: new Set(o.bom ?? rms.map((r) => r.code)) })
const row = (p: ReturnType<typeof plan>, code: string) => p.rows.find((r) => r.code === code)

// ---------------------------------------------------------------- settings
test('settings: defaults, bands, columns', () => {
  const s = withDefaults({})
  assert.equal(s.USD_MARKUP, '1.0825'); assert.equal(s.TPAV_DI_AIR_FACTOR, '1.5'); assert.equal(s.SLUICE_GEARBOX_ABOVE_DN, '300'); assert.equal(s.NEW_GLOBAL_DISCOUNT_PCT, '15')
  assert.equal(bandAmount('150:2500, 300:3500, *:5000', 100), 2500)
  assert.equal(bandAmount('150:2500, 300:3500, *:5000', 300), 3500)
  assert.equal(bandAmount('150:2500, 300:3500, *:5000', 1200), 5000)
  assert.deepEqual(parseColumns('rate=H, code=U, desc='), { rate: 7, code: 20 })
  assert.equal(colLetter(colIndex('AB')), 'AB')
  assert.ok(validateSetting('USD_MARKUP', 'abc')); assert.equal(validateSetting('USD_MARKUP', '1.09'), null)
})

// ---------------------------------------------------------------- attributes
test('attributes: type / seat / PN / size / MOC / std', () => {
  const a = attrsOf('SLUICE VALVE RESILIENT SEATED DI PN16 DN200 IS 14846')
  assert.deepEqual([a.type, a.seat, a.pn, a.dn, a.moc, a.std, a.actuated], ['SLUICE VALVE', 'RESILIENT', 'PN16', 200, 'DI', 'IS 14846', false])
  assert.equal(parsePn('PN-10/16'), 'PN16'); assert.equal(parsePn('CLASS 300'), 'PN40')
  assert.equal(parseStd('IS:1538 Part 4'), 'IS 1538 P4')
  assert.equal(attrsOf('GUN METAL GATE VALVE 50 MM').seat, null) // "metal" in gun metal is not a seat
  assert.ok(attrsOf('BFV DN300 WITH ELECTRIC ACTUATOR').actuated)
})

test('IS 1538 and IS 9523 are never mixed', () => {
  const a = attrsOf('DI FITTING TEE DN200 PN10 IS 1538 SLUICE VALVE')
  const b = attrsOf('DI FITTING TEE DN200 PN10 IS 9523 SLUICE VALVE')
  assert.equal(sameItem(a, b), false)
  assert.equal(sameItem(a, attrsOf('DI FITTING TEE DN200 PN10 IS 1538 SLUICE VALVE')), true)
})

// ---------------------------------------------------------------- quotes
test('USD = RBI x 1.0825, New Global -15%, factors from settings', () => {
  assert.deepEqual(priceQuote({ rate: 10, currency: 'USD', supplier: 'X' }, S()), { inr: 920.13, usd: 10 })
  assert.deepEqual(priceQuote({ rate: 1000, currency: 'INR', supplier: 'New Global Engineering Concern' }, S()), { inr: 850, usd: null })
  assert.deepEqual(priceQuote({ rate: 1000, currency: 'INR', supplier: 'New Global' }, S({ NEW_GLOBAL_DISCOUNT_PCT: '10' })), { inr: 900, usd: null })
  assert.deepEqual(priceQuote({ rate: 10, currency: 'USD', supplier: 'X' }, S({ USD_MARKUP: '1.1' })), { inr: 935, usd: 10 })
  assert.ok('error' in priceQuote({ rate: 10, currency: 'USD', supplier: 'X' }, S({ USD_INR_RBI: '' })))
})

test('Pappu / job-worker rates are never used', () => {
  assert.ok(isExcluded('Pappu Engineering', S())); assert.ok(isExcluded('XYZ (Job Work)', S())); assert.ok(!isExcluded('Viral', S()))
  const p = plan([q({ supplier: 'Pappu', rate: 10 })], [rm('RSV000100', 'SLUICE VALVE')])
  assert.equal(p.summary.excluded, 1); assert.equal(row(p, 'RSV000100')?.newCost ?? null, null)
})

test('latest quote wins; a supplier quoting higher than before keeps the earlier lower rate, flagged', () => {
  const pr = (o: Partial<RawQuote>) => ({ ...q(o), inr: o.rate ?? 1000, usd: null })
  const a = chooseQuote([pr({ rate: 900, supplier: 'A', date: d('2026-01-01') }), pr({ rate: 1100, supplier: 'B', date: d('2026-06-01') })])!
  assert.equal(a.q.inr, 1100); assert.equal(a.flags.length, 0) // another supplier's latest: latest wins
  const b = chooseQuote([pr({ rate: 900, supplier: 'A', date: d('2026-01-01') }), pr({ rate: 1100, supplier: 'A', date: d('2026-06-01') })])!
  assert.equal(b.q.inr, 900); assert.match(b.flags[0], /quoted higher/)
})

// ---------------------------------------------------------------- scope
test('scope: blank cost and pending-docket items only; others kept, never written', () => {
  const rms = [rm('RSV000100', 'A', null), rm('RSV000200', 'B', 500), rm('RSV000300', 'C', 500)]
  const quotes = [q({ code: 'RSV000100' }), q({ code: 'RSV000200', row: 3 }), q({ code: 'RSV000300', row: 4 })]
  const p = plan(quotes, rms, { usage: new Map([['RSV000300', { pending: true }]]) })
  assert.equal(row(p, 'RSV000100')!.status, 'CHANGE')
  assert.equal(row(p, 'RSV000200')!.status, 'KEPT')
  assert.equal(row(p, 'RSV000300')!.status, 'CHANGE')
})

test('a row without RM code is matched on attributes and its code written back; ambiguous = listed', () => {
  const rms = [rm('RSV000100', 'SLUICE VALVE RESILIENT SEATED DI PN16 DN200 IS 14846'), rm('RSV000101', 'SLUICE VALVE RESILIENT SEATED DI PN16 DN250 IS 14846')]
  const desc = 'RS SLUICE VALVE DI PN16 DN200 IS 14846'
  const p = plan([q({ code: null, desc, attrs: attrsOf(desc), row: 9 })], rms)
  assert.equal(row(p, 'RSV000100')!.newCost, 1000)
  assert.deepEqual(p.writeBacks, [{ row: 9, code: 'RSV000100', desc }])
  const twin = [...rms, rm('RSV000102', 'SLUICE VALVE RESILIENT SEATED DI PN16 DN200 IS 14846')]
  const p2 = plan([q({ code: null, desc, attrs: attrsOf(desc), row: 9 })], twin)
  assert.equal(p2.writeBacks.length, 0); assert.match(p2.issues[0].reason, /matches 2 RM items/)
})

// ---------------------------------------------------------------- special items
test('TPAV in CS = DI air valve x 1.5 + CS sluice', () => {
  const rms = [rm('TPV000100', 'TPAV CS DN100 PN16'), rm('AIR000100', 'AIR VALVE DI DN100 PN16', 10000), rm('SLV000100', 'SLUICE VALVE CS DN100 PN16', 20000)]
  const p = plan([], rms)
  assert.equal(row(p, 'TPV000100')!.newCost, 35000)
  assert.equal(plan([], rms, { s: { TPAV_DI_AIR_FACTOR: '2' } }).rows.find((r) => r.code === 'TPV000100')!.newCost, 40000)
  assert.equal(row(plan([], rms.slice(0, 2)), 'TPV000100')!.status, 'NO_RATE')
})

test('actuated = valve + actuator + gearbox + adaptor/assembly band', () => {
  const rms = [rm('BFV000300', 'BUTTERFLY VALVE DI PN10 DN300', 40000), rm('BFA000300', 'BUTTERFLY VALVE DI PN10 DN300 WITH ACTUATOR')]
  const pricer: ActuatorPricer = (_r, _a, extra) => ({ parts: [{ label: 'Actuator', amount: 60000 }, { label: 'Viral gearbox', amount: 15000 }, { label: 'Adaptor / assembly (est.)', amount: extra }], pending: [], flags: [] })
  const p = plan([], rms, { pricer })
  assert.equal(row(p, 'BFA000300')!.newCost, 40000 + 60000 + 15000 + 3500)
  const pend = plan([], rms)
  assert.equal(row(pend, 'BFA000300')!.status, 'NO_RATE')
})

test('size order: a smaller size above a bigger one is scaled down and flagged', () => {
  const rms = [rm('SLV000100', 'SLUICE VALVE DI PN16 DN100', null), rm('SLV000150', 'SLUICE VALVE DI PN16 DN150', null)]
  const p = plan([q({ code: 'SLV000100', rate: 12000 }), q({ code: 'SLV000150', rate: 9000, row: 3 })], rms)
  const r = row(p, 'SLV000100')!
  assert.equal(r.newCost, 6000) // 9000 x 100/150
  assert.match(r.flags.join(' '), /Size order/)
  const wild = plan([q({ code: 'SLV000100', rate: 12000 }), q({ code: 'SLV000150', rate: 4000, row: 3 })], rms)
  assert.equal(row(wild, 'SLV000100')!.newCost, 12000) // a bigger valve at a third of the price is the wrong one
  assert.match(row(wild, 'SLV000100')!.flags.join(' '), /looks wrong/)
  const off = plan([q({ code: 'SLV000100', rate: 12000 }), q({ code: 'SLV000150', rate: 9000, row: 3 })], rms, { s: { SIZE_ORDER_CHECK: '0' } })
  assert.equal(row(off, 'SLV000100')!.newCost, 12000)
})

// ---------------------------------------------------------------- sheet parsing
test('sheet rows: rate / currency / codes', () => {
  assert.deepEqual(parseRate('$7.00', null), { rate: 7, currency: 'USD' })
  assert.deepEqual(parseRate('₹1,200', null), { rate: 1200, currency: 'INR' })
  assert.equal(parseRate('1200', null), null)
  assert.deepEqual(parseRate('1200', 'USD'), { rate: 1200, currency: 'USD' })
  const r = (rate: string, code: string) => { const x = Array(21).fill(''); x[7] = rate; x[15] = 'S'; x[17] = '12-Apr-2025'; x[20] = code; return x }
  const out = parseSource([[], r('$7.00', 'RSD110063'), r('₹1,200', 'RSD110063, RSD110015'), r('$5', 'bad'), r('-', 'RSD110063')], { source: 'CV', columns: withDefaults({}).CV_COLUMNS, fallbackCurrency: null })
  assert.equal(out.quotes.length, 1); assert.equal(out.issues.length, 2); assert.equal(out.codeCol, 20)
  assert.equal(out.quotes[0].date?.toISOString().slice(0, 10), '2025-04-12')
})

test('RM attributes come from the L-columns first', () => {
  const a = rmAttrs({ itemNameAuto: 'VALVE 8 INCH', l2ValveType: 'SLUICE VALVE', l3Dia: '200', l5Material: 'DI', l6Std: 'IS 14846' })
  assert.deepEqual([a.type, a.dn, a.moc, a.std], ['SLUICE VALVE', 200, 'DI', 'IS 14846'])
})

test('Kept items: listed with their new rate, and changed when SCOPE_ALL_ITEMS is on', async () => {
  const { keptWithRate } = await import('../lib/productCost/engine.js')
  const rms = [rm('RSV000200', 'B', 500)]
  const kept = plan([q({ code: 'RSV000200' })], rms)
  assert.equal(row(kept, 'RSV000200')!.status, 'KEPT'); assert.ok(keptWithRate(row(kept, 'RSV000200')!))
  const all = plan([q({ code: 'RSV000200' })], rms, { s: { SCOPE_ALL_ITEMS: '1' } })
  assert.equal(row(all, 'RSV000200')!.status, 'CHANGE')
  const same = plan([q({ code: 'RSV000200', rate: 500 })], rms)
  assert.equal(row(same, 'RSV000200'), undefined) // same cost: not listed, nothing to apply
})

test('only items with a quotation or a BOM record are checked (a pattern with neither is not listed)', () => {
  const rms = [rm('CW1010158', 'PATTERN-PATTERN-900MM-BUTTERFLY VALVE-DUCTILE IRON--PN-1.6'), rm('BFV000900', 'BUTTERFLY VALVE DI PN16 DN900')]
  const none = plan([], rms, { bom: [] })
  assert.equal(none.rows.length, 0); assert.equal(none.summary.notChecked, 2)
  const bom = plan([], rms, { bom: ['BFV000900'] })
  assert.deepEqual(bom.rows.map((r) => [r.code, r.status]), [['BFV000900', 'NO_RATE']])
  const quoted = plan([q({ code: 'BFV000900', rate: 50000 })], rms, { bom: [] })
  assert.deepEqual(quoted.rows.map((r) => [r.code, r.status]), [['BFV000900', 'CHANGE']])
})

test('reviewed prices: parsed from the review CSV; a reviewed cost wins, REJECT refuses the quote, notes become flags', async () => {
  const { parseReviewCsv } = await import('../lib/productCost/review.js')
  const csv = [
    '"RM code","Item","Category","App status","App proposed cost (INR)","My proposed cost (INR)","USD rate","Basis","Note / action"',
    '"RGS010008","TV-BALL VALVE","Valve","Will change","5805.24","","","","REJECT app match: app used WCB gate valve rate for an SS ball valve."',
    '"RSE100015","TV-SLUICE VALVE-200MM","Valve","Kept","13370.18","12981","129.54","China metal-seated rising DN200","Differs from app (13370.18)"',
    '"RCC010031","ACTUATOR","Actuator","No rate","","70000","","AUMA SA30 offer","NEW – app could not match this item"',
    '"RAB010001","BOLTS","Fasteners","No rate","","","","","Bought locally – last PO rate from ERP"',
  ].join('\r\n')
  const { rows, errors } = parseReviewCsv(csv)
  assert.deepEqual(errors, [])
  assert.deepEqual(rows.map((r) => [r.code, r.cost, r.usd, r.reject]), [['RGS010008', null, null, true], ['RSE100015', 12981, 129.54, false], ['RCC010031', 70000, null, false], ['RAB010001', null, null, false]])
  assert.match(parseReviewCsv('"Code","Cost"\n"bad","1"').errors[0], /not an RM code/)

  const rms = [rm('RGS010008', 'TV-BALL VALVE'), rm('RSE100015', 'SLUICE', null), rm('RCC010031', 'ACTUATOR'), rm('RAB010001', 'BOLTS')]
  const p = planProductCost({ quotes: [q({ code: 'RGS010008', rate: 5805.24 }), q({ code: 'RSE100015', rate: 13370.18, row: 3 })], rms, usage: new Map(), settings: S(), pricer: noAct, bomCodes: new Set(), reviewed: new Map(rows.map((r) => [r.code, r])) })
  assert.equal(row(p, 'RGS010008')!.status, 'NO_RATE'); assert.match(row(p, 'RGS010008')!.flags[0], /REJECT/)
  assert.equal(row(p, 'RSE100015')!.newCost, 12981); assert.equal(row(p, 'RSE100015')!.newUsd, 129.54); assert.match(row(p, 'RSE100015')!.flags.join(' '), /differs from the app/)
  assert.equal(row(p, 'RCC010031')!.newCost, 70000); assert.equal(row(p, 'RCC010031')!.status, 'CHANGE')
  assert.equal(row(p, 'RAB010001')!.status, 'NO_RATE'); assert.match(row(p, 'RAB010001')!.flags.join(' '), /Bought locally/)
})

test('reviewed price sheet (PRODUCT_COST_12DEC layout): every reviewed cost is Will change, even out of scope; Status Check / notes are flags; #ERROR! ignored', async () => {
  const { parseReviewValues } = await import('../lib/productCost/review.js')
  const values = [
    ['RM code', 'Item', 'Category', 'Proposed cost (INR)', 'USD rate', 'Basis', 'Status', 'Note (12-Dec-2026, USD x 92.5739 x 1.0825)'],
    ['RGS010009', 'TV-SLUICE VALVE-80MM', 'Valve', '13397', '133.69', 'Tina WCB rising gate PN40 DN80', 'Matches app'],
    ['RKE010002', 'KNIFE GATE VALVE 100MM CS', 'Valve', '12627', '126', 'Tina KGV DN100 DI', 'Check', 'DI rate used for CS KGV – confirm CS rate'],
    ['RCC010050', 'ACTUATORS-SR10Z00F', 'Actuator', '57912', '', 'Rotork K150 offer', 'New', '#ERROR!'],
  ]
  const { rows, errors } = parseReviewValues(values)
  assert.deepEqual(errors, [])
  assert.deepEqual(rows.map((r) => [r.code, r.cost, r.usd, r.note]), [['RGS010009', 13397, 133.69, null], ['RKE010002', 12627, 126, 'Check: DI rate used for CS KGV – confirm CS rate'], ['RCC010050', 57912, null, null]])
  // All three have a cost on file and are on no pending docket: out of scope, still Will change.
  const rms = [rm('RGS010009', 'TV-SLUICE VALVE-80MM', 13000), rm('RKE010002', 'KGV', 12000), rm('RCC010050', 'ACTUATOR', 57912)]
  const p = planProductCost({ quotes: [], rms, usage: new Map(), settings: S(), pricer: noAct, bomCodes: new Set(), reviewed: new Map(rows.map((r) => [r.code, r])) })
  assert.equal(row(p, 'RGS010009')!.status, 'CHANGE'); assert.equal(row(p, 'RGS010009')!.reviewed, true); assert.equal(row(p, 'RGS010009')!.newCost, 13397)
  assert.equal(row(p, 'RKE010002')!.status, 'CHANGE'); assert.match(row(p, 'RKE010002')!.flags.join(' '), /Check: DI rate/)
  assert.equal(row(p, 'RCC010050'), undefined) // same cost as on file: nothing to change
})

test('quotation lines: follow rmItemCode / costRefCode; blank or old RM cost -> new cost; typed by hand left; CF child skipped; actuated uses the bare valve cost', async () => {
  const { planLineUpdates } = await import('../lib/productCost/quotationLines.js')
  const L = (id: string, o: Record<string, unknown>) => ({ id, docket: 'D1', itemName: id, bomId: 'B1', costRefCode: null, rmItemCode: null, parentItemId: null, productCost: null, bareValveCost: null, actuatorTotal: null, actuated: false, ...o })
  const lines = [
    L('old', { rmItemCode: 'RSD110017', productCost: 7000 }),
    L('blank', { rmItemCode: 'RSD110017' }),
    L('hand', { rmItemCode: 'RSD110017', productCost: 6500 }),
    L('ref', { bomId: null, costRefCode: 'rcc010031', productCost: 65000 }),
    L('cf', { rmItemCode: 'RSD110017', productCost: 7000, parentItemId: 'old' }),
    L('act', { rmItemCode: 'RSD110017', productCost: 90000, bareValveCost: 7000, actuatorTotal: 90000, actuated: true }),
    L('other', { rmItemCode: 'RZZ999999', productCost: 1 }),
  ]
  const p = planLineUpdates(lines as never, [{ code: 'RSD110017', oldCost: 7000, newCost: 7576 }, { code: 'RCC010031', oldCost: 65000, newCost: 70000 }])
  assert.deepEqual(p.map((x) => [x.id, x.action, x.newCost]), [['old', 'UPDATE', 7576], ['blank', 'UPDATE', 7576], ['hand', 'LEFT', 7576], ['ref', 'UPDATE', 70000], ['act', 'UPDATE', 7576]])
  assert.equal(p.find((x) => x.id === 'act')!.actuated, true)
})

test('Ready to apply = Will change with no flag', async () => {
  const { readyToApply } = await import('../lib/productCost/engine.js')
  const r = { status: 'CHANGE', flags: [] as string[] }
  assert.ok(readyToApply(r as never))
  assert.ok(!readyToApply({ ...r, flags: ['Review: check'] } as never))
  assert.ok(!readyToApply({ ...r, status: 'KEPT' } as never))
})

test('sheet rows without an RM code match on the sheet columns, and only the same make-up', () => {
  const cols = withDefaults({}).CV_COLUMNS
  const r = (type: string, flange: string, moc = 'Body: DI, Disc: DI, Seat: EPDM') => { const x = Array(21).fill('-'); x[0] = type; x[1] = 'PN16'; x[2] = 'DN100'; x[3] = moc; x[4] = flange; x[7] = '$17.04'; x[20] = ''; return x }
  const quotes = (rows: string[][]) => parseSource([[], ...rows], { source: 'CV', columns: cols, fallbackCurrency: null }).quotes
  const wafer = rm('RCV000100', 'TV-CHECK VALVE-100MM-WAFER-DUCTILE IRON-PN-16'), flanged = rm('RCV000101', 'TV-CHECK VALVE-100MM-FLANGE TYPE-DUCTILE IRON-PN-16')
  const p = plan(quotes([r('Wafer Check Valve', 'Wafer')]), [wafer, flanged])
  assert.ok(row(p, 'RCV000100')!.newCost! > 0)
  assert.equal(row(p, 'RCV000101')?.newCost ?? null, null)
  const part = plan(quotes([r('Sluice Valve Body Casting', '-', 'DI')]), [rm('RSD000100', 'TV-SLUICE VALVE-100MM-DUCTILE IRON-PN-16')])
  assert.equal(row(part, 'RSD000100')?.newCost ?? null, null)
  assert.equal(attrsOf('x', { moc: 'Body: DI, Disc: SS304, Seat: EPDM' }).moc, 'DI')
  assert.equal(attrsOf('TV-SLUICE VALVE-150MM-METAL TO RUBBER-DUCTILE IRON-NON RISING-PN-16').variant, 'NRS')
})

test('a rate row without an RM code fills a blank cost but never moves an existing one by more than 30%', () => {
  const desc = 'SLUICE VALVE RESILIENT SEATED DI PN16 DN200 IS 14846'
  const at = (cost: number | null) => row(plan([q({ code: null, desc, attrs: attrsOf(desc), rate: 1000 })], [rm('RSV000200', desc, cost)], { s: { SCOPE_ALL_ITEMS: '1' } }), 'RSV000200')!
  assert.equal(at(null).status, 'CHANGE'); assert.equal(at(900).status, 'CHANGE')
  assert.equal(at(5000).status, 'KEPT'); assert.match(at(5000).reason!, /30%/)
  assert.equal(row(plan([q({ code: 'RSV000200', rate: 1000 })], [rm('RSV000200', desc, 5000)], { s: { SCOPE_ALL_ITEMS: '1' } }), 'RSV000200')!.status, 'CHANGE')
})
test('the nightly update is due once a day from 2 am IST', async () => {
  const { isDueToday } = await import('../schedular_function/job-heartbeat.js')
  const t = (s: string) => new Date(s)
  assert.equal(isDueToday(null, t('2026-12-16T20:00:00Z')), false) // 1:30 am
  assert.equal(isDueToday(null, t('2026-12-16T21:00:00Z')), true) // 2:30 am
  assert.equal(isDueToday(t('2026-12-16T21:00:00Z'), t('2026-12-17T10:00:00Z')), false)
  assert.equal(isDueToday(t('2026-12-16T10:00:00Z'), t('2026-12-16T21:00:00Z')), true)
})

// ---------------------------------------------------------------- cast steel rules (Puja, 18 Dec 2026)
test('cast steel with no quote: check valve DI x 3, butterfly from Tina ratio, above DN500 DI x 2', () => {
  const rms = [
    rm('RCV000100', 'CHECK VALVE DI PN16 DN100', 10000, { l2ValveType: 'CHECK VALVE', l3Dia: '100', l5Material: 'DI' }),
    rm('RCV000101', 'CHECK VALVE CS PN25 DN100', null, { l2ValveType: 'CHECK VALVE', l3Dia: '100', l5Material: 'CS' }),
    rm('RBF000150', 'BUTTERFLY VALVE DI PN16 DN150', 20000, { l2ValveType: 'BUTTERFLY VALVE', l3Dia: '150', l5Material: 'DI' }),
    rm('RBF000151', 'BUTTERFLY VALVE CS PN25 DN150', null, { l2ValveType: 'BUTTERFLY VALVE', l3Dia: '150', l5Material: 'CS' }),
    rm('RBF000600', 'BUTTERFLY VALVE DI PN16 DN600', 100000, { l2ValveType: 'BUTTERFLY VALVE', l3Dia: '600', l5Material: 'DI' }),
    rm('RBF000601', 'BUTTERFLY VALVE CS PN16 DN600', null, { l2ValveType: 'BUTTERFLY VALVE', l3Dia: '600', l5Material: 'CS' }),
  ]
  const tina = (moc: string, rate: number, row: number) => q({ source: 'TINA', code: null, supplier: 'TIANJIN TANGFA', row, rate, desc: `BUTTERFLY VALVE ${moc} PN25 DN200`, attrs: attrsOf(`BUTTERFLY VALVE ${moc} PN25 DN200`) })
  const p = plan([tina('WCB', 2000, 5), tina('DI', 1000, 6)], rms)
  assert.equal(row(p, 'RCV000101')?.newCost, 30000)
  assert.match(row(p, 'RCV000101')!.basis, /DI x 3/)
  assert.equal(row(p, 'RBF000151')?.newCost, 40000)
  assert.match(row(p, 'RBF000151')!.basis, /Tina DN200/)
  assert.equal(row(p, 'RBF000601')?.newCost, 200000)
})
