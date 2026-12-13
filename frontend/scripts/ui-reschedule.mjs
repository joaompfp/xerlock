// The rescheduled working copy (issue #102, phase 2) in a real browser: a file exported without a
// recalculation is rescheduled, the copy says whose dates they are, and reopening the copy offers no
// recalculation at all, because every date in it is the engine's.
//
//   node scripts/ui-reschedule.mjs [url]

import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

const BASE = process.argv[2] || 'http://localhost:8000/'
const SAMPLE = fileURLToPath(new URL('../../examples/sample-schedule.xer', import.meta.url))
const failures = []
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + name); if (!cond) failures.push(name) }

function stale() {
  let fields = [], table = ''
  return Buffer.from(readFileSync(SAMPLE, 'utf8').split('\n').map(l => {
    const p = l.split('\t')
    if (p[0] === '%T') table = p[1]
    if (p[0] === '%F') fields = p.slice(1)
    if (p[0] === '%R' && table === 'TASK' && ['EW-030', 'ST-020'].includes(p[1 + fields.indexOf('task_code')]) && p[1 + fields.indexOf('status_code')] !== 'TK_Complete') {
      for (const f of ['early_start_date', 'early_end_date']) {
        const i = 1 + fields.indexOf(f)
        if (p[i]) { const d = new Date(p[i].replace(' ', 'T') + 'Z'); d.setUTCDate(d.getUTCDate() + 3); p[i] = d.toISOString().slice(0, 16).replace('T', ' ') }
      }
    }
    return p.join('\t')
  }).join('\n'))
}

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

const p = await open(stale(), 'stale.xer')
ok('the stale file is offered a recalculation', (await p.locator('.recalc-banner.offer').count()) === 1)
await p.locator('.sb-item', { hasText: 'Working copy' }).first().click()
await p.getByRole('button', { name: 'Write rescheduled copy' }).click()
await p.waitForSelector('.rc-figures', { timeout: 180000 })
const card = await p.locator('.rc-card').innerText()
ok('the copy says its dates are XERlock\'s, not P6\'s', /recalculated by XERlock, not by Primavera P6/.test(card))
ok('it reports reading itself back with no differences', /0 of \d+\s*\n?\s*differences on reading it back/.test(card))
ok('it says how many stored dates were wrong', /[1-9]\d*\s*\n?\s*stored dates that were wrong/.test(card))
ok('it lists what it declined to write', /Not written: \d+ completed activities were left exactly as the file has them/.test(card))
ok('the settings used are stated', /Settings used: \w+ progress mode, FT_\w+ float, lag on the rcal_\w+ calendar, critical = .*, data date \d{4}-/.test(card))

const dl = p.waitForEvent('download')
await p.getByRole('button', { name: /^Download .*\.xer$/ }).click()
const copy = readFileSync(await (await dl).path())
ok('the file downloads', copy.length > 1000 && copy.slice(0, 6).toString() === 'ERMHDR')

const mdl = p.waitForEvent('download')
await p.getByRole('button', { name: /manifest/ }).click()
const manifest = JSON.parse(readFileSync(await (await mdl).path(), 'utf8'))
ok('the manifest carries the provenance block', manifest.rescheduled && /not by Primavera P6/.test(manifest.rescheduled.statement) && manifest.rescheduled.round_trip.differing === 0)

const again = await open(copy, 'copy.xer')
ok('reopening the copy offers no recalculation: its dates are the engine\'s', (await again.locator('.recalc-banner').count()) === 0)

if (errors.length) { console.log('FAIL  page errors:', errors.slice(0, 3)); failures.push('errors') }
await b.close()
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1) }
console.log('\nRescheduled working copy: all checks pass.')
