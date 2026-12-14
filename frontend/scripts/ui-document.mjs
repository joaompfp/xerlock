// The Document view (XERlock#139 section 2) in a real browser: open the file as a document, add an activity and link it
// in, see the engine's dates under their basis, save the document, write a .xer and read it back as a schedule; a
// refusal is named and changes nothing.
//
//   node scripts/ui-document.mjs [url]

import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

const BASE = process.argv[2] || 'http://localhost:8000/'
const SAMPLE = fileURLToPath(new URL('../../examples/sample-schedule.xer', import.meta.url))
const failures = []
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + name); if (!cond) failures.push(name) }

const b = await chromium.launch()
const errors = []
const p = await b.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true })
p.on('pageerror', e => errors.push(e.message))
await p.goto(BASE)
await p.setInputFiles('#fileInput', { name: 'sample.xer', mimeType: 'application/octet-stream', buffer: readFileSync(SAMPLE) })
await p.waitForSelector('.sb-item', { state: 'attached', timeout: 120000 })

await p.locator('.sb-item', { hasText: 'Document' }).first().click()
ok('before opening, the view offers the loaded file as a document', await p.getByRole('button', { name: 'Open this file as a document' }).isVisible())
await p.getByRole('button', { name: 'Open this file as a document' }).click()
await p.waitForSelector('.doc-headline', { timeout: 120000 })
const head = await p.locator('.doc-headline').innerText()
ok('it counts the activities and relationships and states the finish as XERlock\'s', /24\s*activities/.test(head) && /29\s*relationships/.test(head) && /XERlock's engine/.test(head))
ok('the basis of the dates is on the page', /not verified against a P6 export/.test(await p.locator('.doc-basis').innerText()))

// add an activity, then link it after ST-020
await p.locator('.doc-edit .doc-code').first().fill('ZZ-NEW')
await p.locator('.doc-edit .doc-name').first().fill('Added in the document')
await p.locator('.doc-edit .doc-num').first().fill('24')
await p.getByRole('button', { name: 'Apply' }).click()
await p.waitForFunction(() => /ZZ-NEW/.test(document.querySelector('.doc-table')?.innerText || ''), null, { timeout: 60000 })
ok('the new activity is listed and marked as created here', await p.locator('.doc-new').count() === 1)
await p.locator('.doc-edit .doc-select').first().selectOption({ label: 'Add a relationship' })
await p.locator('.doc-edit .doc-code').nth(0).fill('ST-020')
await p.locator('.doc-edit .doc-code').nth(1).fill('ZZ-NEW')
await p.getByRole('button', { name: 'Apply' }).click()
await p.waitForFunction(() => document.querySelectorAll('.doc-log li').length === 2, null, { timeout: 60000 })
ok('the log records both operations in words', /Added ZZ-NEW/.test(await p.locator('.doc-log li').first().innerText()) && /Linked ST-020 → ZZ-NEW/.test(await p.locator('.doc-log li').nth(1).innerText()))
const newRow = p.locator('.doc-table tr', { hasText: 'ZZ-NEW' })
ok('the new activity has calculated dates', /\d{4}-\d{2}-\d{2}/.test(await newRow.innerText()))

// a refusal is named and nothing changes
await p.locator('.doc-edit .doc-code').nth(0).fill('ZZ-NEW')
await p.locator('.doc-edit .doc-code').nth(1).fill('ST-020')
await p.getByRole('button', { name: 'Apply' }).click()
await p.waitForSelector('.doc-error', { timeout: 60000 })
ok('a link that would close a loop is refused by name', /logic loop/.test(await p.locator('.doc-error').first().innerText()))
ok('and the log is unchanged', await p.locator('.doc-log li').count() === 2)

// save the document, write a .xer
const [saved] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Save the document (.json)' }).click()])
const doc = JSON.parse(readFileSync(await saved.path(), 'utf8'))
ok('the saved document is canonical JSON with identities and the log', doc.schema_version === 1 && doc.activities.length === 25 && doc.log.length === 2)
const [xer] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Write a .xer' }).click()])
const text = readFileSync(await xer.path(), 'utf8')
ok('the .xer carries the added activity', /ZZ-NEW/.test(text) && text.startsWith('ERMHDR'))
await p.waitForSelector('.doc-loss')
ok('and says what it does not carry', /created here/.test(await p.locator('.doc-loss').innerText()))

// the written file opens as a schedule
const q = await b.newPage({ viewport: { width: 1400, height: 900 } })
q.on('pageerror', e => errors.push(e.message))
await q.goto(BASE)
await q.setInputFiles('#fileInput', { name: 'back.xer', mimeType: 'application/octet-stream', buffer: Buffer.from(text, 'utf8') })
await q.waitForSelector('.sb-item', { state: 'attached', timeout: 120000 })
await q.locator('.sb-item', { hasText: 'Activity table' }).first().click()
ok('the file written from the document reads back as a schedule with the new activity', /ZZ-NEW/.test(await q.locator('body').innerText()))

await b.close()
ok('no page errors', errors.length === 0)
if (failures.length) { console.log(`\n${failures.length} check(s) failed`); process.exit(1) }
