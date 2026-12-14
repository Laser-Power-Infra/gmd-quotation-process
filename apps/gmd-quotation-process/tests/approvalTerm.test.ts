import test from 'node:test'
import assert from 'node:assert/strict'
import { approvalTerm } from '../lib/commercialTerms.js'

test('offer Approval term: our scope only above 50 lakh', () => {
  const docs = 'We shall provide all the necessary documents as and when required for the approval'
  assert.equal(approvalTerm(5_000_000.01), 'It shall be in our scope')
  assert.equal(approvalTerm(5_000_000), docs)
  assert.equal(approvalTerm(0), docs)
})
