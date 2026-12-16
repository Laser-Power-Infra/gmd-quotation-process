import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import Handlebars from 'handlebars'
import { pcCertificateData, pcLetterData, safeFileName, type PcItemLike, type PcOrderLike } from '../lib/pc/pcData.js'

const LIB = path.join(import.meta.dirname, '..', 'lib', 'pc')
const render = (name: string, data: object) => Handlebars.compile(fs.readFileSync(path.join(LIB, name), 'utf-8'))(data)
const d = (s: string) => new Date(`${s}T00:00:00Z`)

const FULL: PcOrderLike = {
  party: 'Kalpataru Projects', partyOrderNo: 'PO/12/2024', orderDateText: '05-Mar-2024', invoiceNos: 'GMD/101, GMD/102',
  firstSupply: d('2024-06-10'), lastSupply: d('2024-09-30'), periodEnd: d('2026-03-30'), termMonths: 18,
  project: 'Water supply scheme', utility: 'PHED', consignee: 'EE PHED Howrah', deliveryDestination: 'Howrah', letterRef: 'GMD/PC/01',
}
const NULLS: PcOrderLike = { party: 'X', partyOrderNo: null, orderDateText: null, invoiceNos: null, firstSupply: null, lastSupply: null, periodEnd: null, termMonths: null, project: null, utility: null, consignee: null, deliveryDestination: null, letterRef: null }
const ITEM: PcItemLike = { item: 'DI Butterfly Valve', size: '300', pressureRating: 'PN16', qty: 2, uom: 'Nos.', invoiceNos: 'GMD/101', supplyDate: d('2024-06-10') }
const NULL_ITEM: PcItemLike = { item: 'Gate valve', size: null, pressureRating: null, qty: null, uom: null, invoiceNos: null, supplyDate: null }

test('letter with full data', () => {
  const html = render('pc_request_letter.hbs', pcLetterData(FULL, [ITEM]))
  for (const s of ['GMD/PC/01', 'PO No. PO/12/2024 dated 05-Mar-2024', '10-Jun-2024', '30-Sep-2024', '18 months', '30-Mar-2026', 'Water supply scheme', 'EE PHED Howrah', 'Puja Agarwal', 'DI Butterfly Valve', 'PN16'])
    assert.ok(html.includes(s), s)
})

test('certificate with full data has no GMD letterhead', () => {
  const html = render('pc_certificate.hbs', pcCertificateData(FULL, [ITEM]))
  assert.ok(html.includes('PERFORMANCE CERTIFICATE') && html.includes('PO/12/2024') && html.includes('GMD/101'))
  assert.ok(!html.includes('Head Office'))
})

test('mostly-null data renders no undefined / null text', () => {
  for (const html of [render('pc_request_letter.hbs', pcLetterData(NULLS, [NULL_ITEM])), render('pc_certificate.hbs', pcCertificateData(NULLS, [NULL_ITEM]))])
    assert.doesNotMatch(html, /undefined|null|NaN/)
})

test('letter never mentions the bank guarantee', () => {
  const html = render('pc_request_letter.hbs', pcLetterData(FULL, [ITEM]))
  assert.doesNotMatch(html, /guarantee|\bBG\b/i)
})

test('file names are sanitised and capped', () => {
  assert.equal(safeFileName('Letter', 'A & B/Co.', 'PO 1/2'), 'PC_Letter_A_B_Co._PO_1_2.pdf')
  assert.equal(safeFileName('Certificate', 'X', null), 'PC_Certificate_X.pdf')
  assert.ok(safeFileName('Letter', 'P'.repeat(300), 'Q').length <= 120)
})
