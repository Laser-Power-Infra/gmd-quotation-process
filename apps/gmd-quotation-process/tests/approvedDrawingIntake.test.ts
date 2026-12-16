import test from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import { parseIntake, pickPages } from '../lib/approvedDrawingIntake.js'

const pdf = async (widths: number[]) => {
  const d = await PDFDocument.create()
  for (const w of widths) d.addPage([w, 500])
  return Buffer.from(await d.save())
}
const sheet = { file: 0, page: 3, doc: 'GAD', family: 'SLV', pn: 16, sizes: [{ mm: 80, holes: 8 }] }

test('the line PDF holds exactly the asked pages, in order', async () => {
  const docs = [await PDFDocument.load(await pdf([101, 102, 103])), await PDFDocument.load(await pdf([201, 202]))]
  const out = await PDFDocument.load(await pickPages(docs, [{ file: 0, page: 1 }, { file: 1, page: 2 }, { file: 0, page: 3 }]))
  assert.deepEqual(out.getPages().map((p) => p.getWidth()), [101, 202, 103])
  await assert.rejects(pickPages(docs, [{ file: 1, page: 3 }]), /page 3 is not in the PDF/)
})

test('the body is checked before anything is read from it', async () => {
  const file = { name: 'a.pdf', data: (await pdf([100])).toString('base64') }
  const ok = parseIntake({ refs: [' PO12345 ', 'PO12345'], files: [file], sheets: [{ ...sheet, family: 'ROCKET', drilling: 'x' }], coverPages: [{ file: 0, page: 1 }] })
  assert.deepEqual(ok.refs, ['PO12345'])
  assert.equal(ok.sheets[0].family, 'OTHER')
  assert.equal(ok.sheets[0].drilling, null)
  assert.equal(ok.dryRun, false)
  for (const bad of [
    null, {}, { refs: ['PO12345'], files: [] }, { refs: [], files: [file], sheets: [sheet] }, { refs: ['PO12345'], files: [file], sheets: [] },
    { refs: ['PO12345'], files: [{ name: 'x.pdf', data: Buffer.from('<html>').toString('base64') }], sheets: [sheet] },
    { refs: ['PO12345'], files: [file], sheets: [{ ...sheet, file: 1 }] }, { refs: ['PO12345'], files: [file], sheets: [{ ...sheet, doc: 'QAP' }] },
  ]) assert.throws(() => parseIntake(bad), Error, JSON.stringify(bad)?.slice(0, 80))
})
