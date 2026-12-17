import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSuppliers, poAboveCost, poUnitCost, rfqMessage, bomRequestMessage, indianMobile, inOfficeHours, offerMessage } from '../lib/waMessages.js'

test('indianMobile: picks the first mobile, never a landline or foreign number', () => {
  assert.equal(indianMobile('+91 98306-00932'), '919830600932')
  assert.equal(indianMobile('09830600932'), '919830600932')
  assert.equal(indianMobile('033-22123456 / 98306 00932'), '919830600932')
  for (const v of [null, '', '033-22123456', '+1 415 555 0100', '12345']) assert.equal(indianMobile(v), null)
})
test('office hours are Mon-Sat 9 to 19 IST', () => {
  assert.equal(inOfficeHours(new Date('2026-12-17T03:29:00Z')), false) // Thu 8:59
  assert.equal(inOfficeHours(new Date('2026-12-17T03:30:00Z')), true) // Thu 9:00
  assert.equal(inOfficeHours(new Date('2026-12-17T13:30:00Z')), false) // Thu 19:00
  assert.equal(inOfficeHours(new Date('2026-12-20T06:00:00Z')), false) // Sunday
})
test('offerMessage: name, docket, email; revised wording', () => {
  const t = offerMessage({ docketNumber: 'GMD/2026-27/677', contactPerson: 'Mr. Rao', project: null, email: 'a@b.com', revised: true })
  assert.match(t, /^Dear Mr\. Rao,/)
  assert.match(t, /revised quotation no\. GMD\/2026-27\/677 has been mailed to you at a@b\.com/)
  assert.match(offerMessage({ docketNumber: '1', email: 'a@b.com', revised: false }), /^Dear Sir\/Madam,[\s\S]*Our quotation no\. 1 has/)
})
test('bomRequestMessage: new items first, older ones marked reminder, long lists cut', () => {
  const i = (n: number, isNew: boolean) => ({ itemCode: `F${n}`, itemName: 'TPAV', source: 'DOCKET:677', isNew })
  const t = bomRequestMessage('Dishina', [i(1, false), i(2, true)], 'http://app/bom')
  assert.ok(t.indexOf('(1) F2 - TPAV [Docket 677]\n') > 0 && t.includes('(2) F1 - TPAV [Docket 677] - reminder'))
  assert.match(bomRequestMessage('D', Array.from({ length: 20 }, (_, n) => i(n, true)), ''), /aur 5 item app mein/)
})

test('suppliers: name and number per line', () => {
  assert.deepEqual(parseSuppliers('Tina: +86 138-0000-0000\nRuby'), { list: [{ name: 'Tina', phone: '8613800000000' }], bad: ['Ruby'] })
})
test('supplier enquiry carries the specification only', () => {
  const t = rfqMessage('Tina', [{ itemType: 'BUTTERFLY VALVE', size: '300', pn: 'PN-16', moc: 'DI', operation: 'GEAR', rmType: '1538', qty: 12 }])
  assert.match(t, /\(1\) BUTTERFLY VALVE\nSize: DN300 \| Pressure: PN-16 \| Body: DI\nOperation: GEAR \| Flange drilling: IS 1538 \| Qty: 12 nos/)
  assert.doesNotMatch(t, /docket|client|Rs|INR/i)
})
test('PO above RM cost: import rates carry the mark-up, kg rates go per piece, unlike units are not compared', () => {
  const l = { poNo: '1', poDate: null, supplier: null, code: 'R', name: null, uom: 'NOS', rate: 100, exchange: 1, rmCost: 100, pcsWgt: null }
  assert.equal(poAboveCost(poUnitCost(l, 1.0825), 100), false)
  assert.equal(poAboveCost(poUnitCost({ ...l, rate: 101 }, 1.0825), 100), true)
  assert.equal(Math.round(poUnitCost({ ...l, rate: 10, exchange: 90 }, 1.0825)! * 100) / 100, 974.25)
  assert.equal(poUnitCost({ ...l, uom: 'KGS', rate: 115, pcsWgt: 20 }, 1), 2300)
  assert.equal(poUnitCost({ ...l, uom: 'KGS', rate: 115 }, 1), null)
  assert.equal(poAboveCost(500, null), false)
})
