// Health over time: snapshots saved in the browser are re-run under today's configuration and shown oldest first with
// the score, the checks that moved, and the basis said beside them.
//
//   node scripts/ui-health-history.mjs [url]

import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

const BASE = process.argv[2] || 'http://localhost:8000/'
const SAMPLE = fileURLToPath(new URL('../../examples/sample-schedule.xer', import.meta.url))
const failures = []
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + name); if (!cond) failures.push(name) }

// An earlier update of the same programme: the sample with its data date a month before.
function earlier() {
  let fields = [], table = ''
  return Buffer.from(readFileSync(SAMPLE, 'utf8').split('\n').map(l => {
    const p = l.split('\t')
    if (p[0] === '%T') table = p[1]
    if (p[0] === '%F') fields = p.slice(1)
    if (p[0] === '%R' && table === 'PROJECT') {
      const i = 1 + fields.indexOf('last_recalc_date')
      if (i > 0 && p[i]) p[i] = '2026-02-02 08:00'
    }
    return p.join('\t')
  }).join('\n'))
}

// A revised submission with the SAME data date and the same number of activities: one activity's float differs.
function revised() {
  let fields = [], table = '', done = false
  return Buffer.from(readFileSync(SAMPLE, 'utf8').split('\n').map(l => {
    const p = l.split('\t')
    if (p[0] === '%T') table = p[1]
    if (p[0] === '%F') fields = p.slice(1)
    if (p[0] === '%R' && table === 'TASK' && !done) {
      const i = 1 + fields.indexOf('total_float_hr_cnt')
      const st = 1 + fields.indexOf('status_code')
      if (i > 0 && p[i] && p[i] !== '0' && p[st] !== 'TK_Complete') { p[i] = String(Number(p[i]) + 80); done = true }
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

// save the earlier update as a snapshot
const old = await open(earlier(), 'update-1.xer')
await nav(old, 'Compare')
await old.getByRole('button', { name: /Save current file as snapshot/ }).click()
await old.waitForSelector('.snap-save:has-text("Saved")', { timeout: 30000 })
await old.close()
const rev = await open(revised(), 'update-1b.xer')
await nav(rev, 'Compare')
await rev.getByRole('button', { name: /Save current file as snapshot/ }).click()
await rev.waitForSelector('.snap-save:has-text("Saved")', { timeout: 30000 })
await rev.close()

const p = await open(readFileSync(SAMPLE), 'update-2.xer')
await nav(p, 'Health check')
await p.waitForSelector('.hc-results')
const section = p.locator('.health-section', { hasText: 'Health over time' })
await section.locator('.cs-head, button, [role=button]').first().click().catch(() => {})
await p.getByRole('button', { name: 'Show the history' }).click()
await p.waitForSelector('.hh-table', { timeout: 60000 })
ok('the saved snapshots and this file are listed, oldest first', (await p.locator('.hh-table tbody tr').count()) === 3 && /2026-02-02/.test(await p.locator('.hh-table tbody tr').first().innerText()))
ok('this file is marked as the one on screen', /on screen/.test(await p.locator('.hh-now').innerText()))
ok('the score is drawn as well as listed', (await p.locator('.hh-spark circle').count()) === 3)
ok('the basis is said beside the numbers', /configured now/.test(await p.locator('.health-section', { hasText: 'Health over time' }).innerText()))
ok('a revision with the same data date and size is another update, not the one on screen', (await p.locator('.hh-table tbody tr').count()) === 3)
const headline = (await p.locator('.score-num').first().innerText()).trim()
ok('this file\'s row carries the same score as the headline', (await p.locator('.hh-now .num-cell').first().innerText()).trim() === headline)
ok('a float ledger follows one activity through the updates', (await p.locator('.hh-ledger tbody tr').count()) === 3)
ok('and shows the finish and float each update stored', /\d+(\.\d+)?d|--|—/.test(await p.locator('.hh-ledger tbody tr').last().innerText()))
await b.close()
ok('no page errors', errors.length === 0)
if (failures.length) { console.log(`\n${failures.length} check(s) failed`); process.exit(1) }
console.log('\nHealth history: all checks pass.')
