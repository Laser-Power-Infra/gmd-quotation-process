import test from 'node:test'
import assert from 'node:assert/strict'
import { isOwnOfferSubject, pickEnquiryThread, subjectKey, threadStartedAt, type ThreadOption } from '../lib/docketThreadLink.js'

const docketAt = new Date('2026-12-16T06:00:00Z')
const opt = (o: Partial<ThreadOption> = {}): ThreadOption => ({
  threadId: 't1', subject: 'Enquiry for valves', startedAt: new Date('2026-12-15T06:00:00Z'), lastAt: null, msgCount: 1, direct: true, docketNo: '', ...o,
})

test('a Gmail thread id gives the time of its first mail', () => {
  const ms = Date.UTC(2026, 11, 17, 9, 42, 26)
  assert.equal(threadStartedAt((BigInt(ms) << BigInt(20)).toString(16).padStart(16, '0'))?.getTime(), ms)
  assert.equal(threadStartedAt('thread-1'), null)
})

test('one subject line: Re and Fwd are the same conversation', () => {
  assert.equal(subjectKey('RE: Fwd:  Enquiry  For Valve'), subjectKey('Enquiry for valve'))
  const hit = pickEnquiryThread([opt({ threadId: 'fwd', subject: 'Fwd: Enquiry for valves', direct: false, msgCount: 4 }), opt({ threadId: 'own', msgCount: 2 }), opt()], docketAt)
  assert.equal(hit?.threadId, 'own')
})

test('two different subjects of the client are left to a person', () => {
  assert.equal(pickEnquiryThread([opt(), opt({ threadId: 't2', subject: 'Enquiry for DI pipes' })], docketAt), null)
})

test('mails after the docket, older than 30 days, of another docket, or our own offer are never the enquiry', () => {
  assert.equal(pickEnquiryThread([opt({ startedAt: new Date('2026-12-17T06:00:00Z') })], docketAt), null)
  assert.equal(pickEnquiryThread([opt({ startedAt: new Date('2026-11-01T06:00:00Z') })], docketAt), null)
  assert.equal(pickEnquiryThread([opt({ docketNo: 'GMD/2026-27/1' })], docketAt), null)
  assert.ok(isOwnOfferSubject('Re: Offer - GMD/2026-27/677'))
  assert.equal(pickEnquiryThread([opt({ subject: 'Revised Offer - GMD/2026-27/677' })], docketAt), null)
})
