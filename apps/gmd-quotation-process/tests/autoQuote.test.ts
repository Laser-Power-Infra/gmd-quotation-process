import test from 'node:test'
import assert from 'node:assert/strict'
import { nextRun, planAutoQuote, saysDoNotQuote, type AutoItem } from '../lib/autoQuote.js'
import { buildDocketEmailHtml } from '../lib/docketEmailTemplate.js'

const item = (id: string, o: Partial<AutoItem> = {}): AutoItem => ({ id, name: id, quantity: 1, cost: 100, quotedRate: 130, validation: null, blockers: [], warnings: [], ...o })
const created = new Date('2026-12-17T05:00:00Z') // Thu 10:30 IST
const at = (iso: string) => new Date(iso)
const plan = (items: AutoItem[], now: Date, holds: string[] = []) => planAutoQuote({ createdAt: created, holds, items }, now)

test('all items costed and clean: sent in the first run', () => {
  assert.deepEqual(plan([item('a'), item('b')], at('2026-12-17T05:50:00Z')), { action: 'SEND', reasons: [], sendIds: ['a', 'b'], leftOut: [] })
})
test('an item without a cost is waited for, then left out in the last run before 24 hours', () => {
  const items = [item('a'), item('b', { cost: null, quotedRate: null, blockers: ['MOC blank'] })]
  assert.equal(plan(items, at('2026-12-17T10:50:00Z')).action, 'WAIT')
  const last = plan(items, at('2026-12-18T04:50:00Z')) // Fri 10:20, next run 11:20 is past 24 h
  assert.deepEqual([last.action, last.sendIds, last.leftOut], ['SEND', ['a'], ['b']])
})
test('a Saturday docket goes on Saturday evening, not after Sunday', () => {
  const sat = { createdAt: at('2026-12-19T06:00:00Z'), holds: [], items: [item('a'), item('b', { cost: null })] }
  assert.equal(planAutoQuote(sat, at('2026-12-19T11:50:00Z')).action, 'WAIT') // 17:20, 18:20 still to come
  assert.equal(planAutoQuote(sat, at('2026-12-19T12:50:00Z')).action, 'SEND') // 18:20, next is Monday
  assert.equal(nextRun(at('2026-12-19T12:50:00Z')).toISOString(), '2026-12-21T03:50:00.000Z')
})
test('a costed item that fails a check holds the docket; it is never dropped from the offer', () => {
  const now = at('2026-12-18T04:50:00Z')
  for (const bad of [{ blockers: ['VA% below the minimum'] }, { warnings: ['cost looks wrong'] }, { quotedRate: null }, { validation: 'No' }, { quantity: 0 }])
    assert.equal(plan([item('a'), item('b', bad)], now).action, 'HOLD')
  assert.equal(plan([item('a')], now, ['no client email']).action, 'HOLD')
  assert.equal(plan([item('a', { cost: null })], now).action, 'HOLD')
})
test('the mail names the items left out, escaped', () => {
  const base = { docketNumber: '1', pdfUrl: '', fileName: 'a.pdf' }
  assert.match(buildDocketEmailHtml({ ...base, leftOut: ['DPCV <300>'] }), /following item will be sent separately: DPCV &lt;300&gt;\./)
  assert.doesNotMatch(buildDocketEmailHtml(base), /sent separately/)
})
test('a pending docket goes with its costed items; the rest are named as following', () => {
  const late = at('2026-12-20T05:00:00Z'), items = [item('a'), item('b', { cost: null, quotedRate: null })]
  const p = planAutoQuote({ createdAt: created, holds: [], items, pending: true }, late)
  assert.equal(p.action, 'SEND')
  assert.deepEqual(p.leftOut, ['b'])
  assert.equal(planAutoQuote({ createdAt: created, holds: [], items: [item('b', { cost: null, quotedRate: null })], pending: true }, late).action, 'HOLD')
  assert.equal(planAutoQuote({ createdAt: created, holds: [], items: [item('a', { warnings: ['no item image'] })], pending: true }, late).action, 'SEND')
  assert.equal(planAutoQuote({ createdAt: created, holds: [], items: [item('a')], pending: true }, late).action, 'SEND')
})
test('a mail that says not to quote is seen; ordinary enquiry words are not', () => {
  for (const t of ['not to be quoted', 'Do not quote this party', "pls don't send quotation"]) assert.equal(saysDoNotQuote(t), true, t)
  for (const t of ['Kindly quote your best price', 'rates not to be exceeded', 'Please do not forget to quote']) assert.equal(saysDoNotQuote(t), false, t)
})
