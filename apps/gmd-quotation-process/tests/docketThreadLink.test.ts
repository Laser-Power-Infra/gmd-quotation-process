import test from 'node:test'
import assert from 'node:assert/strict'
import { enquiryThreadFields, isOwnOfferSubject, isUnansweredOffer, pickEnquiryThread, subjectKey, threadStartedAt, type ThreadOption } from '../lib/docketThreadLink.js'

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

test('a Gmail conversation names its docket only when there is exactly one in it', () => {
  const t = { threadId: '1', subject: 'Enquiry', sender: 'a', to: 'b', cc: '', date: '2026-12-16T05:44:24Z', msgCount: 2, files: [] as string[], body: 'Please refer-GMD/2026-27/676' }
  assert.equal(enquiryThreadFields(t).docketNo, 'GMD/2026-27/676')
  assert.equal(enquiryThreadFields({ ...t, body: t.body + ' and GMD/2026-27/431' }).docketNo, null)
  assert.equal(enquiryThreadFields({ ...t, body: 'PFA', files: ['ODISHA_X_GMD_2026_27_0187.pdf'] }).docketNo, 'GMD/2026-27/187')
})

test('our own unanswered offer mail is not the conversation to continue', () => {
  assert.ok(isUnansweredOffer({ subject: 'Offer - GMD/2026-27/677', msgCount: 1 }))
  assert.ok(!isUnansweredOffer({ subject: 'Offer - GMD/2026-27/664', msgCount: 5 }))
})
