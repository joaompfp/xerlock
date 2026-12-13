// Progress edits in a working copy (issue #102, phase 3) in a real browser: record an actual start on an
// activity, ask for the dates to be recalculated in the same copy, download it, and reopen it: the
// activity is in progress and the copy offers no recalculation, because its dates are the engine's.
//
//   node scripts/ui-progress-edits.mjs [url]

import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

const BASE = process.argv[2] || 'http://localhost:8000/'
const SAMPLE = fileURLToPath(new URL('../../examples/sample-schedule.xer', import.meta.url))
const failures = []
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + name); if (!cond) failures.push(name) }

const b = await chromium.launch()
const errors = []
async function open(buffer, name) {
  const p = await b.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true })
  p.on('pageerror', e => errors.push(e.message))
  await p.goto(BASE)
  await p.setInputFiles('#fileInput', { name, mimeType: 'application/octet-stream', buffer })
  await p.waitForSelector('.sb-item', { state: 'attached', timeout: 120000 })
  return p
}

const p = await open(readFileSync(SAMPLE), 'sample.xer')
await p.locator('.sb-item', { hasText: 'Working copy' }).first().click()
await p.getByRole('button', { name: 'Add a change' }).click()
await p.locator('.wc-edit .wc-select').first().selectOption({ label: 'Record an actual start' })
ok('an unfinished progress row says what it needs, and is not sent', /Pick an activity/.test(await p.locator('.wc-row-hint').innerText()) && await p.getByRole('button', { name: 'Write working copy' }).isDisabled())
await p.locator('.wc-edit .wc-code').first().fill('ST-020')
await p.locator('.wc-edit .wc-date').first().fill('2026-03-02T08:00')
ok('a finished row can be written', !(await p.getByRole('button', { name: 'Write working copy' }).isDisabled()))

await p.locator('.wc-also input').check()
await p.getByRole('button', { name: 'Write working copy' }).click()
await p.waitForSelector('.wc-headline', { timeout: 180000 })
const note = await p.locator('.wc-body .recalc-note').last().innerText()
ok('the copy says its dates are XERlock\'s, not P6\'s', /recalculated by XERlock, not by Primavera P6/.test(note))
ok('and that it read back with no differences', /read back with 0 differences/.test(note))
const steps = await p.locator('.pipe .pipe-step').allInnerTexts()
ok('the copy shows how it was made as steps: source, edits, copy, read back', steps.length === 4 && /Source/.test(steps[0]) && /edit/.test(steps[1]) && /Working copy/.test(steps[2]) && /Read back/.test(steps[3]))
ok('and the read-back step is marked verified when it found no differences', (await p.locator('.pipe .pipe-ok').count()) === 1)
ok('the journal lists the edit and the reschedule', /ST-020/.test(await p.locator('.wc-body').innerText()))

const dl = p.waitForEvent('download')
await p.getByRole('button', { name: /Download/ }).first().click()
const copy = readFileSync(await (await dl).path())

const again = await open(copy, 'copy.xer')
ok('reopening the copy offers no recalculation', (await again.locator('.recalc-banner').count()) === 0)
await again.locator('.sb-item', { hasText: 'Activity table' }).first().click()
await again.waitForSelector('.act-row')
ok('the activity is now in progress', /Active/.test(await again.locator('.act-row', { hasText: 'ST-020' }).innerText()))

// Without the box ticked, the copy keeps the file's dates and says so.
const plain = await open(readFileSync(SAMPLE), 'sample.xer')
await plain.locator('.sb-item', { hasText: 'Working copy' }).first().click()
await plain.getByRole('button', { name: 'Add a change' }).click()
await plain.locator('.wc-edit .wc-select').first().selectOption({ label: 'Set the data date' })
await plain.locator('.wc-edit .wc-date').first().fill('2026-03-09T08:00')
ok('the data date needs no activity', (await plain.locator('.wc-edit .wc-code').count()) === 0)
await plain.getByRole('button', { name: 'Write working copy' }).click()
await plain.waitForSelector('.wc-headline', { timeout: 120000 })
ok('without the recalculation the copy makes no claim about dates', (await plain.locator('.wc-body .recalc-note').count()) === 0)

if (errors.length) { console.log('FAIL  page errors:', errors.slice(0, 3)); failures.push('errors') }
await b.close()
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1) }
console.log('\nProgress edits: all checks pass.')
