// Progress or replanning across updates: the saved updates of one programme, split pair by pair in the browser.
//
//   node scripts/ui-halfstep-sequence.mjs [url]

import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

const BASE = process.argv[2] || 'http://localhost:8000/'
const SAMPLE = fileURLToPath(new URL('../../examples/sample-schedule.xer', import.meta.url))
const failures = []
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + name); if (!cond) failures.push(name) }

// An earlier submission of the same programme: a critical activity needs 80 hours less work than the sample says.
function shorter() {
  let fields = [], table = ''
  return Buffer.from(readFileSync(SAMPLE, 'utf8').split('\n').map(l => {
    const p = l.split('\t')
    if (p[0] === '%T') table = p[1]
    if (p[0] === '%F') fields = p.slice(1)
    if (p[0] === '%R' && table === 'TASK' && p[1 + fields.indexOf('task_code')] === 'MEP-020') {
      for (const f of ['target_drtn_hr_cnt', 'remain_drtn_hr_cnt']) p[1 + fields.indexOf(f)] = '400'
    }
    return p.join('\t')
  }).join('\n'))
}

const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: 1300, height: 900 } })
const errors = []
async function open(buffer, name) {
  const p = await ctx.newPage()
  p.on('pageerror', e => errors.push(e.message))
  await p.goto(BASE)
  await p.setInputFiles('#fileInput', { name, mimeType: 'application/octet-stream', buffer })
  await p.waitForSelector('.sb-item', { state: 'attached', timeout: 120000 })
  return p
}
const nav = (p, label) => p.locator('.sb-item', { hasText: label }).first().click()

const old = await open(shorter(), 'update-1.xer')
await nav(old, 'Compare')
await old.getByRole('button', { name: /Save current file as snapshot/ }).click()
await old.waitForSelector('.snap-save:has-text("Saved")', { timeout: 30000 })
await old.close()

const p = await open(readFileSync(SAMPLE), 'update-2.xer')
await nav(p, 'Compare')
await p.setInputFiles('#compareFileInput', { name: 'baseline.xer', mimeType: 'application/octet-stream', buffer: readFileSync(SAMPLE) })
await p.waitForSelector('.scorecard', { timeout: 60000 })
const section = p.locator('.compare-section', { hasText: 'Progress or replanning, across updates' })
await section.locator('.cs-head, button, [role=button]').first().click().catch(() => {})
await section.getByRole('button', { name: 'Split each update' }).click()
await p.waitForSelector('.hs-steps', { timeout: 120000 })
ok('one step: the saved update, then this file', (await p.locator('.hs-steps tbody tr').count()) === 1)
const cells = (await p.locator('.hs-steps tbody tr').first().locator('td.num').allInnerTexts()).map(t => t.trim())
ok('the 80 hours the plan was lengthened by show as replanning (+10 days), not progress', cells[0] === '0' && cells[1] === '+10' && cells[2] === '+10')
const text = await section.innerText()
ok('the sum is said to be a sum of splits, not first against last', /not the split of the first file against the last/.test(text))
ok('the method and its order are said', /progress applied first/.test(text))
ok('the totals are shown', /days from replanning/.test(text))
await b.close()
ok('no page errors', errors.length === 0)
if (failures.length) { console.log(`\n${failures.length} check(s) failed`); process.exit(1) }
console.log('\nHalf-step sequence: all checks pass.')
