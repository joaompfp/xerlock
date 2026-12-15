// The what-if fragnet: proposed activities tied into the network, rescheduled in the browser, shown as proposed.
//
//   node scripts/ui-fragnet.mjs [url]

import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

const BASE = process.argv[2] || 'http://localhost:8000/'
const SAMPLE = fileURLToPath(new URL('../../examples/sample-schedule.xer', import.meta.url))
const failures = []
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + name); if (!cond) failures.push(name) }

const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 } })
const errors = []
const p = await ctx.newPage()
p.on('pageerror', e => errors.push(e.message))
await p.goto(BASE)
await p.setInputFiles('#fileInput', { name: 'sample.xer', mimeType: 'application/octet-stream', buffer: readFileSync(SAMPLE) })
await p.waitForSelector('.sb-item', { state: 'attached', timeout: 120000 })
await p.locator('.sb-item', { hasText: 'What-if' }).first().click()
await p.waitForSelector('.wi-edit')

const fill = async (label, value, n = 0) => { const l = p.getByLabel(label, { exact: true }).nth(n); await l.fill(String(value)) }

await p.locator('.wi-select').first().selectOption('add_fragnet')
ok('the fragnet editor says what a proposed activity is not', /default calendar and carry no constraint or progress/.test(await p.locator('.fg').innerText()))
await p.getByRole('button', { name: 'Run what-if' }).click()
ok('an empty fragnet is not a change', /Add at least one change/.test(await p.locator('.wi-error').innerText()))

await fill('Proposed activity ID', 'VO-1')
await fill('Proposed activity name', 'Variation order works')
await fill('Proposed activity duration in working days', 80)
await fill('Predecessor', 'FIT-030', 0)
await fill('Successor', 'VO-1', 0)
await p.getByRole('button', { name: 'Add a relationship' }).click()
await fill('Predecessor', 'VO-1', 1)
await fill('Successor', 'CX-010', 1)
ok('a complete fragnet shows no problem', (await p.locator('.wi-row-hint').count()) === 0)

await p.getByRole('button', { name: 'Run what-if' }).click()
await p.waitForSelector('.wi-headline', { timeout: 120000 })
ok('the finish moves later', /^\+/.test((await p.locator('.wi-h-delta').innerText()).trim()))
ok('the applied list names the fragnet and what it assumes', /fragnet of 1 proposed activity/.test(await p.locator('.wi-applied').innerText()) && /default calendar/.test(await p.locator('.wi-applied').innerText()))
const added = p.locator('.wi-added')
ok('the proposed activity has its own table', /VO-1/.test(await added.innerText()) && /Variation order works/.test(await added.innerText()))
ok('and is marked proposed', (await added.locator('.tag-prop').count()) === 1)
ok('and critical, as it pushed the finish', (await added.locator('.tag-crit').count()) === 1)
ok('it is not offered as an activity to jump to', (await added.locator('.to-gantt').count()) === 0)

// A problem is named before a run.
await p.getByRole('button', { name: 'Add a relationship' }).click()
await fill('Predecessor', 'FIT-030', 2)
await fill('Successor', 'CX-010', 2)
ok('a relationship between two activities of the file is refused inline', /both ends are in the file/.test(await p.locator('.wi-row-hint').innerText()))
await p.getByRole('button', { name: 'Run what-if' }).click()
await p.waitForSelector('.wi-error')
ok('the run says which change is wrong', /Change 1: Relationship 3/.test(await p.locator('.wi-error').innerText()))

ok('no page errors', errors.length === 0)
await b.close()
if (failures.length) { console.log(`\n${failures.length} check(s) failed`); process.exit(1) }
console.log('\nall checks passed')
