import test from 'node:test'
import assert from 'node:assert/strict'
import { latestQuotes, parseQuoteRows, quoteToInr, type Quote } from '../lib/consolidatedValveRates.js'

const q = (o: Partial<Quote> = {}): Quote => ({ code: 'RSD110063', rate: 100, currency: 'INR', supplier: 'X', offerNo: '', date: null, basis: '', row: 2, ...o })
const d = (s: string) => new Date(s)

test('latest dated quote wins; undated loses to dated', () => {
  const m = latestQuotes([q({ rate: 1, date: d('2025-04-01') }), q({ rate: 2, date: d('2025-06-01') }), q({ rate: 3, date: d('2025-05-01') }), q({ rate: 4 })])
  assert.equal(m.get('RSD110063')!.rate, 2)
})

test('USD = reference x 1.0825', () => assert.equal(quoteToInr(q({ rate: 10, currency: 'USD' }), 80), 866))
test('INR passes through', () => assert.equal(quoteToInr(q({ rate: 1200 }), 80), 1200))
test('New Global (Howrah) -15%', () => {
  assert.equal(quoteToInr(q({ rate: 1000, supplier: 'New Global Engineering Concern, Howrah' }), 80), 850)
  assert.equal(quoteToInr(q({ rate: 10, currency: 'USD', supplier: 'New Global Engineering Concern, Howrah' }), 80), 736.1)
})

test('parser: one code kept, multi-code reported, no code ignored', () => {
  const row = (rate: string, code: string, date = '12-Apr-2025') => { const r = Array(21).fill(''); r[7] = rate; r[15] = 'S'; r[17] = date; r[20] = code; return r }
  const { quotes, issues } = parseQuoteRows([[], row('$7.00', 'RSD110063'), row('₹1,200', 'RSD110063, RSD110015'), row('$5', ''), row('-', 'RSD110063', '-')])
  assert.equal(quotes.length, 1)
  assert.deepEqual([quotes[0].rate, quotes[0].currency, quotes[0].date?.toISOString().slice(0, 10)], [7, 'USD', '2025-04-12'])
  assert.equal(issues.length, 2)
})
