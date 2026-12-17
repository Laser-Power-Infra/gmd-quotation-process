import test from 'node:test'
import assert from 'node:assert/strict'
import { billChecks, pendingLines, type PartyEntries } from '../lib/accountsPending.js'

const now = new Date('2026-12-17T06:00:00Z')
const e = (vrNo: string, amount: number, billNo: string | null = null, date = '2026-12-01') => ({ vrNo, amount, billNo, date })
const party = (bills: PartyEntries['bills'], payments: PartyEntries['payments']): PartyEntries => ({ accCode: 'E01', party: 'ACME', bills, payments })

test('pairs on bill no. first, then equal amount, then leaves one line; total is the smaller side', () => {
  const lines = pendingLines(party([e('P1', 500, 'A/01'), e('P2', 300), e('P3', 1000), e('P4', 50)], [e('W1', 200, 'a-01'), e('W2', 300), e('W3', 700)]), now)
  assert.deepEqual(lines.map((l) => [l.kind, l.billVr, l.payVr, l.amount]), [
    ['bill', 'P1', 'W1', 200],
    ['amount', 'P1', 'W2', 300],
    ['balance', 'P2, P3, P4', 'W3', 700],
  ])
  assert.equal(lines.reduce((s, l) => s + l.amount, 0), 1200)
  assert.equal(lines[0].days, 16)
})
test('nothing pending when only one side is open', () => {
  assert.deepEqual(pendingLines(party([e('P1', 500)], []), now), [])
  assert.deepEqual(pendingLines(party([e('P1', 500)], [e('W1', 0)]), now), [])
})
const grn = { accCode: 'E01', partyBillNo: 'B1', vrNo: 'G1', orderVrNo: 'PO1', orderSlNo: '1', itemCode: 'X', qty: 10, value: 1200 }
const po = { poNo: 'PO1', poLineNo: '1', uom: 'PCS', altUom: 'PCS', rate: 100, exchange: 1 }
test('bill checks', () => {
  const c = billChecks([party([e('PB1', 1416, 'B1'), e('PB2', 900, 'B2'), e('GA1', 77, 'C9'), e('GA2', 77, 'C-9')], [e('W1', 5000)])], [grn], [po])
  assert.deepEqual(c.map((l) => [l.check, l.amount]), [
    ['Paid, bill not booked', 2530],
    ['Purchase bill without GRN', 900],
    ['Received above PO rate', 200],
    ['Same bill booked twice', 77],
  ])
})
test('a PO in two units is not compared, and no GRN list flags nothing', () => {
  const p = [party([e('PB1', 1416, 'B1')], [])]
  assert.deepEqual(billChecks(p, [grn], [{ ...po, altUom: 'KG' }]), [])
  assert.deepEqual(billChecks(p, [], [po]), [])
})
