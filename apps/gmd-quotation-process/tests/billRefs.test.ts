import test from 'node:test'
import assert from 'node:assert/strict'
import { billInfoFor, buildBillInfo, mcNosFromParticular } from '../lib/debtorJoins.js'

const sale = (vrNo: string, orderVrNo: string | null, partyRefNo: string | null, itemCode: string, qtyIssued: string | null = null) => ({ vrNo, orderVrNo, partyRefNo, itemCode, qtyIssued })

test('bill info: MC -> contract -> contract date / PO, several MCs, other-series contract, no MC', () => {
  const m = buildBillInfo(
    [
      sale('GD22Y-00008', 'OD22Y-00009', 'PO-A', 'FAD1', '3'),
      sale('GD26Y-00050', 'OD26Y-00094', 'PO-X', 'FBS1', '2'), // contract of an earlier year
      sale('GD26Y-00050', 'OD26Y-00099', 'PO-X', 'FGC1', '1'), // second MC, other series
      sale('GD26Y-00051', null, null, 'FZZ1'), // MC only in the DEBTORS particular
    ],
    [],
    {
      particulars: [
        { vrNo: 'GD26Y-00051', particular: 'Sales against Challan No- GD26Y-00051 Order No-OD26Y-00100 Dt: 14-OCT-26' },
        { vrNo: 'OB21Y-00000', particular: null },
        { vrNo: 'SR26Y-00010', particular: 'Sales against Order/Bill No-GD26Y-00139' },
      ],
      mcContracts: [
        { mcNo: 'OD22Y-00009', contractNo: 'S122Y-00019' },
        { mcNo: 'OD26Y-00094', contractNo: 'SD25Y-00198' },
        { mcNo: 'OD26Y-00094', contractNo: 'SD25Y-00198' }, // one row per MC line
        { mcNo: 'OD26Y-00099', contractNo: 'SF26Y-00004' },
      ],
      contracts: [
        { vrNo: 'S122Y-00019', vrDate: '31-dec-2022', partyRefNo: 'PO-A', partyRefDate: '30-mar-2022', mcNo: 'OD22Y-00009' },
        { vrNo: 'SD25Y-00198', vrDate: '01-mar-2026', partyRefNo: 'PO-Y', partyRefDate: '02-feb-2026', mcNo: 'OD26Y-00094' },
        { vrNo: 'SF26Y-00004', vrDate: '05-sep-2026', partyRefNo: 'PO-X', partyRefDate: '01-sep-2026', mcNo: null },
        { vrNo: 'SD26Y-00001', vrDate: '01-oct-2026', partyRefNo: 'PO-Z', partyRefDate: '01-oct-2026', mcNo: 'OD26Y-00100' }, // found through its own MC NO column
      ],
      itemNames: { FBS1: 'BUTTERFLY' },
    },
  )
  const a = billInfoFor(m, 'GD22Y-00008')!
  assert.deepEqual(a.mcNos, ['OD22Y-00009'])
  assert.deepEqual(a.contracts, [{ no: 'S122Y-00019', date: '31-dec-2022', poRef: 'PO-A', poDate: '30-mar-2022' }])
  assert.equal(a.poRef, 'PO-A')
  assert.equal(a.poMismatch, false)
  const b = billInfoFor(m, 'GD26Y-00050')!
  assert.equal(b.orderNo, 'OD26Y-00094, OD26Y-00099')
  assert.deepEqual(b.contracts.map((c) => c.no), ['SD25Y-00198', 'SF26Y-00004'])
  assert.equal(b.poRef, 'PO-Y, PO-X')
  assert.equal(b.poMismatch, false) // the invoice's PO-X is one of the contract POs
  assert.equal(b.items, 'FBS1 BUTTERFLY x2, FGC1 x1')
  const c = billInfoFor(m, 'GD26Y-00051')!
  assert.deepEqual(c.mcNos, ['OD26Y-00100'])
  assert.equal(c.contracts[0]?.no, 'SD26Y-00001')
  // vouchers without an MC get no entry, callers show "-"
  assert.equal(billInfoFor(m, 'OB21Y-00000'), undefined)
  assert.equal(billInfoFor(m, 'SR26Y-00010'), undefined)
})

test('bill info: PO ref on the invoice differs from the contract one -> contract shown, flagged', () => {
  const m = buildBillInfo([sale('G1', 'OD1', 'PO-ON-BILL', 'I')], [], {
    mcContracts: [{ mcNo: 'OD1', contractNo: 'S1' }],
    contracts: [{ vrNo: 'S1', vrDate: null, partyRefNo: 'PO-ON-CONTRACT', partyRefDate: null, mcNo: null }],
  })
  assert.equal(billInfoFor(m, 'G1')!.poRef, 'PO-ON-CONTRACT')
  assert.equal(billInfoFor(m, 'G1')!.poMismatch, true)
  // no contract found: the invoice's own PO ref stands, nothing to compare, no flag
  const n = buildBillInfo([sale('G2', 'OD2', 'PO-ON-BILL', 'I')], [])
  assert.equal(billInfoFor(n, 'G2')!.poRef, 'PO-ON-BILL')
  assert.equal(billInfoFor(n, 'G2')!.poMismatch, false)
})

test('mcNosFromParticular reads every Order No-<MC>', () => {
  assert.deepEqual(mcNosFromParticular('Sales against Challan No- GD1 Order No-OD26Y-00085 Dt: 1-OCT-26'), ['OD26Y-00085'])
  assert.deepEqual(mcNosFromParticular(null), [])
  assert.deepEqual(mcNosFromParticular('Opening balance'), [])
})
