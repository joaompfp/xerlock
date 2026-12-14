// Structural edits in a working copy (XERlock#139 Phase A) in a real browser: insert an activity, hang it after another
// by its new code in the same batch, recalculate, download the copy and reopen it: the activity is there with dates.
// Then dissolve one, and see a refusal name its reason.
//
//   node scripts/ui-structure.mjs [url]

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
await p.locator('.wc-edit .wc-select').first().selectOption({ label: 'Insert an activity' })
ok('an insert row asks for a code, a name and a duration, and says where it goes', /root WBS/.test(await p.locator('.wc-fields').first().innerText()))
await p.locator('.wc-edit .wc-code').first().fill('ZZ-NEW')
await p.locator('.wc-edit .wc-name').first().fill('Inserted in the browser')
await p.locator('.wc-edit .wc-num').first().fill('3')

await p.getByRole('button', { name: 'Add a change' }).click()
await p.locator('.wc-edit .wc-select').nth(1).selectOption({ label: 'Add a relationship' })
await p.locator('.wc-edit tr').nth(2).locator('.wc-code').first().fill('ST-020')
await p.locator('.wc-edit tr').nth(2).locator('.wc-code').nth(1).fill('ZZ-NEW')
ok('a relationship may name the activity inserted above it', !(await p.getByRole('button', { name: 'Write working copy' }).isDisabled()))

await p.locator('.wc-also input').check()
await p.getByRole('button', { name: 'Write working copy' }).click()
await p.waitForSelector('.wc-headline', { timeout: 180000 })
const body = await p.locator('.wc-body').innerText()
ok('the journal names the insert and what it took from the project', /inserted ZZ-NEW/.test(body) && /defaults used/.test(body))
ok('the copy reads back with no differences', /read back with 0 differences/.test(await p.locator('.wc-body .recalc-note').last().innerText()))

const dl = p.waitForEvent('download')
await p.getByRole('button', { name: /Download/ }).first().click()
const copy = readFileSync(await (await dl).path())
const again = await open(copy, 'copy.xer')
await again.locator('.sb-item', { hasText: 'Activity table' }).first().click()
await again.waitForSelector('.act-row')
const row = again.locator('.act-row', { hasText: 'ZZ-NEW' })
ok('the reopened copy has the activity', (await row.count()) === 1)
ok('with dates, which are the engine\'s', /\d{2}-[A-Z][a-z]{2}-\d{2}\s+\d{2}-[A-Z][a-z]{2}-\d{2}/.test(await row.innerText()))

// A dissolve that would change the logic is refused by name, and no file is written.
const q = await open(readFileSync(SAMPLE), 'sample.xer')
await q.locator('.sb-item', { hasText: 'Working copy' }).first().click()
await q.getByRole('button', { name: 'Add a change' }).click()
await q.locator('.wc-edit .wc-select').first().selectOption({ label: 'Dissolve an activity (join its logic)' })
await q.locator('.wc-edit .wc-code').first().fill('EW-030')
await q.getByRole('button', { name: 'Write working copy' }).click()
await q.waitForSelector('.wc-error, .wc-headline', { timeout: 120000 })
const msg = (await q.locator('.wc-error').count()) ? await q.locator('.wc-error').innerText() : ''
ok('a dissolve XERlock cannot carry is refused with its reason', /has started|not finish-to-start|nothing to join/.test(msg))
ok('and no copy is offered', (await q.locator('.wc-headline').count()) === 0)

// A relationship may name an inserted activity only from a row below the insert: above it the code would be read as an id.
const f = await open(readFileSync(SAMPLE), 'sample.xer')
await f.locator('.sb-item', { hasText: 'Working copy' }).first().click()
await f.getByRole('button', { name: 'Add a change' }).click()
await f.locator('.wc-edit .wc-select').first().selectOption({ label: 'Add a relationship' })
await f.locator('.wc-edit tr').nth(1).locator('.wc-code').first().fill('ST-020')
await f.locator('.wc-edit tr').nth(1).locator('.wc-code').nth(1).fill('ZZ-NEW')
await f.getByRole('button', { name: 'Add a change' }).click()
await f.locator('.wc-edit tr').nth(2).locator('.wc-select').first().selectOption({ label: 'Insert an activity' })
await f.locator('.wc-edit tr').nth(2).locator('.wc-code').first().fill('ZZ-NEW')
await f.locator('.wc-edit tr').nth(2).locator('.wc-name').first().fill('Late insert')
ok('a relationship above the insert it names is flagged, not sent', /inserted by a row below/.test(await f.locator('.wc-row-hint').first().innerText()))

// An insert that is not complete is not sent, so a relationship below it cannot name it either.
const g = await open(readFileSync(SAMPLE), 'sample.xer')
await g.locator('.sb-item', { hasText: 'Working copy' }).first().click()
await g.getByRole('button', { name: 'Add a change' }).click()
await g.locator('.wc-edit .wc-select').first().selectOption({ label: 'Insert an activity' })
await g.locator('.wc-edit .wc-code').first().fill('3')                       // a code with no name: incomplete
await g.getByRole('button', { name: 'Add a change' }).click()
await g.locator('.wc-edit tr').nth(2).locator('.wc-select').first().selectOption({ label: 'Add a relationship' })
await g.locator('.wc-edit tr').nth(2).locator('.wc-code').first().fill('ST-020')
await g.locator('.wc-edit tr').nth(2).locator('.wc-code').nth(1).fill('3')
ok('a relationship to an incomplete insert is flagged, so a numeric code cannot be read as an id', /No activity has that successor/.test(await g.locator('.wc-row-hint').last().innerText()))
ok('and nothing is offered to write', await g.getByRole('button', { name: 'Write working copy' }).isDisabled())

await b.close()
ok('no page errors', errors.length === 0)
if (failures.length) { console.log(`\n${failures.length} check(s) failed`); process.exit(1) }
