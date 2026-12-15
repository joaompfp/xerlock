// Recalculate mode (utils/recalcMode.ts, issue #102 phase 1): a file exported without a recalculation
// is offered a recalculation; recalculated values are marked everywhere they show and named on every
// view; the views that do not mark them keep the file's own values; and the export says where each
// date came from. A current file is offered nothing.
//
//   node scripts/ui-recalculate.mjs [url]

import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

const BASE = process.argv[2] || 'http://localhost:8000/'
const SAMPLE = fileURLToPath(new URL('../../examples/sample-schedule.xer', import.meta.url))
const CODE = 'EW-030'
const failures = []
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + name); if (!cond) failures.push(name) }

// The sample with one activity's stored dates pushed three days later: what an export that was never
// recalculated in P6 looks like.
function stale() {
  let fields = [], table = ''
  return Buffer.from(readFileSync(SAMPLE, 'utf8').split('\n').map(l => {
    const p = l.split('\t')
    if (p[0] === '%T') table = p[1]
    if (p[0] === '%F') fields = p.slice(1)
    if (p[0] === '%R' && table === 'TASK' && p[1 + fields.indexOf('task_code')] === CODE) {
      // and its stored float is wrong too (the engine says 96 h): the file puts it on the near-critical watchlist, the recalculation does not
      const tf = 1 + fields.indexOf('total_float_hr_cnt')
      if (tf > 0) p[tf] = '40'
      for (const f of ['early_start_date', 'early_end_date', 'restart_date', 'reend_date']) {
        const i = 1 + fields.indexOf(f)
        if (i > 0 && p[i]) { const d = new Date(p[i].replace(' ', 'T') + 'Z'); d.setUTCDate(d.getUTCDate() + 3); p[i] = d.toISOString().slice(0, 16).replace('T', ' ') }
      }
    }
    return p.join('\t')
  }).join('\n'))
}

const b = await chromium.launch()
const errors = []
async function open(file, name) {
  const p = await b.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true })
  p.on('pageerror', e => errors.push(e.message))
  await p.goto(BASE)
  await p.setInputFiles('#fileInput', { name, mimeType: 'application/octet-stream', buffer: file })
  await p.waitForSelector('.sb-item', { state: 'attached', timeout: 120000 })
  return p
}
const nav = (p, label) => p.locator('.sb-item', { hasText: label }).first().click()

const current = await open(readFileSync(SAMPLE), 'sample.xer')
ok('a current file is offered no recalculation', (await current.locator('.recalc-banner').count()) === 0)
await current.close()

const p = await open(stale(), 'stale.xer')
const banner = p.locator('.recalc-banner')
ok('a file whose stored dates are out of date is offered a recalculation', (await banner.count()) === 1 && /out of date/.test(await banner.innerText()))
await nav(p, 'Activity table')
await p.waitForSelector('.act-row')
ok('nothing is marked, and nothing replaced, before the user asks', (await p.locator('.recalc-val').count()) === 0)
const row = p.locator('.act-row', { hasText: CODE })
// The activity is in progress, so its Start is the actual start and only its Finish is the engine's to place.
const storedEnd = (await row.locator('td').nth(6).innerText()).trim()

await nav(p, 'Critical path')
await p.waitForSelector('.insight-card')
ok('the file as stored has the activity on its near-critical watchlist', /EW-030/.test(await p.locator('.insight-card').innerText()))
await nav(p, 'What-if')
ok('before recalculating, the what-if refuses a stale file and says how to proceed', /Recalculate the file/.test(await p.locator('.wi-notice').innerText()))
await nav(p, 'Risk simulation')
ok('before recalculating, the risk simulation says how to proceed, naming both tools', /what-if or a risk simulation/.test(await p.locator('.risk-notice').innerText()))
await nav(p, 'Activity table')
await banner.getByRole('button', { name: 'Recalculate' }).click()
await p.waitForSelector('.recalc-banner:not(.offer)', { timeout: 180000 })
const text = await p.locator('.recalc-banner').innerText()
ok('the banner says XERlock recalculated, with its version', /Recalculated by XERlock v\d/.test(text))
ok('it counts the activities whose stored dates were wrong', /stored dates differ in 1 activity/.test(text))
ok('it names the views that show recalculated values and says the rest keep the file\'s', /Activity table/.test(text) && /Every other view shows the file's own values/.test(text))
ok('the table says what its dates were calculated under', /Calculated under:.*(progress|float)/i.test(await p.locator('.calc-settings').first().innerText()))
ok('recalculated values are marked in the table', (await p.locator('.recalc-val').count()) > 10)
const recEnd = (await row.locator('td').nth(6).innerText()).trim()
ok('the wrong stored date was replaced by the recalculated one', recEnd !== storedEnd)
ok('a value the file got wrong is marked stronger', (await row.locator('.recalc-val.differs').count()) >= 1)
const tip = await row.locator('.recalc-val.differs').first().getAttribute('title')
ok('hovering shows what the file stored', /Recalculated by XERlock\. The file stored:/.test(tip || '') && /\(wrong\)/.test(tip || ''))

// An in-progress activity's Start is its actual start, from the file: it must not claim to be XERlock's.
ok('an actual start is not marked as recalculated', (await row.locator('td').nth(5).locator('.recalc-val').count()) === 0)
ok('the sidebar says its headline figures are still the file\'s', /the file's own, not the recalculation's/.test(await p.locator('.sb-project').innerText()))
await p.locator('.tb-export button').first().click()
ok('the export menu says what the files will say about the recalculation', /Provenance sheet/.test(await p.locator('.export-recalc').innerText()))
await p.locator('.tb-export button').first().click()
// A touch and keyboard path to what the file stored: columns beside the recalculated values, off by default.
ok('the stored columns are off until asked for', (await p.locator('.stored-col').count()) === 0)
await p.getByRole('button', { name: 'As stored' }).click()
ok('"As stored" adds what the file stored beside the recalculated values', (await row.locator('td').nth(9).innerText()).trim() === storedEnd)
await p.getByRole('button', { name: 'As stored' }).click()
ok('and removes them again', (await p.locator('.stored-col').count()) === 0)
ok('the mark is neutral, not the colour of a link', await p.evaluate(() => { const v = document.querySelector('.recalc-val'); return !!v && getComputedStyle(v, '::after').color !== getComputedStyle(document.documentElement).getPropertyValue('--accent') }))
ok('the Path column exists in Recalculate mode', (await p.locator('.data-table thead th', { hasText: 'Path' }).count()) === 1)
ok('a numbered cell is marked and its hover says the numbering is XERlock\'s', await p.evaluate(() => { const c = [...document.querySelectorAll('.data-table td .recalc-val')].find(e => /^\d+$/.test(e.textContent.trim()) && /float path/i.test(e.parentElement.title)); return !!c && /numbered by XERlock/.test(c.parentElement.title) && /the file stores no such number|does not read/.test(c.parentElement.title) }))
await nav(p, 'Review')
ok('the banner stays on every view', (await p.locator('.recalc-banner:not(.offer)').count()) === 1)
await nav(p, 'Gantt chart')
await p.getByRole('button', { name: 'Expand all WBS' }).click()
await p.waitForSelector('.g-bar')
ok('the Gantt says what its dates were calculated under', (await p.locator('.calc-settings:visible').count()) === 1)
ok('the Gantt draws recalculated bars dashed', (await p.locator('.g-bar.recalc').count()) > 5)
ok('and rings the one the file got wrong', (await p.locator('.g-bar.recalc-differs').count()) === 1)
ok('its key says what dashed means', /Recalculated by XERlock/.test(await p.locator('.sb-legend').innerText()))
ok('the label column marks recalculated finish and float per cell', (await p.locator('.g-label .g-col-date.recalc-val').count()) > 3 && (await p.locator('.g-label .g-col-float.recalc-val').count()) > 3)
ok('and its hover says what the file stored', /The file stored:/.test(await p.locator('.g-label .g-col-float.recalc-val').first().getAttribute('title')))
ok('a WBS span says it is built from recalculated dates', (await p.locator('.g-label-wbs .g-col-date.recalc-val').count()) > 0 && /recalculated dates/.test(await p.locator('.g-label-wbs .g-col-date.recalc-val').first().getAttribute('title')))
const barTip = await p.locator('.g-bar.recalc-differs').getAttribute('title')
ok('a bar\'s hover says whose dates they are and what the file stored', /Recalculated by XERlock, not P6\. The file stored:/.test(barTip || ''))
await nav(p, 'Review')
const reviewNote = await p.locator('.review .recalc-note').innerText()
ok('the Review states in its own page whose values it shows', /recalculated by XERlock v\d/.test(reviewNote))
ok('and its sentences are spaced as sentences', !/[a-z0-9)]\.[A-Z]/.test(reviewNote))
await nav(p, 'Health check')
ok('the Health check says which of its sections describe the file as exported', /Recalculation and Critical Path Test sections describe the file as exported/.test(await p.locator('.health-wrap .recalc-note').innerText()))
ok('and says its counts are marked at view level, not value by value', /marked at view level/.test(await p.locator('.health-wrap .recalc-note').innerText()))
await p.getByRole('button', { name: /^Export/ }).click()
const [jdl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Review document (.json)' }).click()])
const doc = JSON.parse(readFileSync(await jdl.path(), 'utf8'))
ok('the review document carries the statement', Array.isArray(doc.provenance) && /recalculated by XERlock v\d.*not by Primavera P6/.test(doc.provenance[0]))
await nav(p, 'Critical path')
await p.waitForSelector('.node')
ok('the critical path says what its dates were calculated under', (await p.locator('.calc-settings:visible').count()) === 1)
ok('the network draws recalculated boxes dashed', (await p.locator('.node.recalc').count()) > 3)
ok('and its key says what dashed means', /Recalculated by XERlock/.test(await p.locator('.graph-toolbar .legend').innerText()))
// the marks arrive a moment after the boxes are drawn, so wait for them instead of counting at once
await p.waitForFunction(() => document.querySelectorAll('.node.recalc .node-recalc-val').length > 3, null, { timeout: 5000 }).catch(() => {})
const markedInBoxes = await p.locator('.node.recalc .node-recalc-val').count()
ok(`the float and dates inside a recalculated box are marked (${markedInBoxes} marked)`, markedInBoxes > 3)
ok('the near-critical watchlist follows the recalculation: the activity whose stored float was wrong is no longer on it', !/EW-030/.test(await p.locator('.cp-below-section').innerText()))
await p.locator('.node.recalc').first().click()
await p.waitForSelector('.detail-drawer .drawer-recalc')
ok('the values in the panel are marked too', (await p.locator('.detail-drawer .stat-tile .recalc-val').count()) >= 1)
ok('a panel opened on an activity says whose dates it shows', /Recalculated by XERlock, not P6/.test(await p.locator('.drawer-recalc').innerText()))
await p.keyboard.press('Escape')

await nav(p, 'What-if')
ok('the what-if says it starts from the recalculation', /starts from XERlock's recalculation/.test(await p.locator('.wi-wrap').innerText()))
await p.locator('.wi-select').first().selectOption('set_duration')
await p.locator('.wi-code').first().fill(CODE)
await p.locator('.wi-num').first().fill('15')
await p.getByRole('button', { name: 'Run what-if' }).click()
await p.waitForSelector('.wi-note:has-text("baseline is XERlock")', { timeout: 120000 })
ok('its result says the baseline is the recalculation, not the file', /nothing was checked against its stored dates/.test(await p.locator('.wi-wrap').innerText()))
await nav(p, 'Risk simulation')
ok('the risk simulation is no longer a dead end once recalculated: it says it starts from the recalculation', /starts from XERlock's recalculation/.test(await p.locator('.risk-wrap').innerText()))
await p.getByRole('button', { name: 'Run simulation' }).click()
await p.waitForSelector('.hist-line', { timeout: 180000 })
ok('and runs, saying its plan is the recalculation, not a check against the stored dates', /nothing was checked against its stored dates/.test(await p.locator('.risk-method').innerText()))
ok('the deterministic finish says whose finish it is and is marked', /XERlock's recalculation/.test(await p.locator('.rk-basis').first().innerText()) && (await p.locator('.rk .recalc-val').count()) === 1)
await p.getByRole('button', { name: 'Compute' }).click()
await p.waitForSelector('.ras .risk-table', { timeout: 240000 })
const ras = await p.locator('.ras').innerText()
ok('the per-activity table states its own iterations, seed and factors', /iterations, seed \d+, duration factors/.test(ras))
ok('its drag basis holds for every row, not one activity\'s hours', /Drag \(/.test(ras) && !/\d+ h to \d+ h/.test(ras) && /default calendar/.test(ras))
ok('a drag cell\'s hover gives its own row\'s hours', /Remaining duration tested: [\d.]+ h to 0 h/.test((await p.locator('.ras td[title^="Remaining duration tested"]').first().getAttribute('title')) || ''))

await nav(p, 'Activity table')
await p.getByRole('button', { name: 'Risk statistics' }).click()
ok('the statistics appear as columns in the activity table, each with its basis', (await p.locator('.sim-head').count()) === 5 && /Simulation, not the file/.test((await p.locator('.sim-head').first().getAttribute('title')) || ''))
ok('and each value is marked as simulated, with the iterations and seed in its hover', (await p.locator('.sim-val').count()) > 10 && /iterations, seed \d+/.test((await p.locator('.sim-val').first().getAttribute('title')) || ''))
await p.locator('.sim-head', { hasText: 'Critical %' }).click(); await p.locator('.sim-head', { hasText: 'Critical %' }).click()
const topCrit = await p.locator('.act-row').first().locator('.sim-val').first().innerText()
ok('sorting by criticality puts the most often critical activity first', /^\d+%/.test(topCrit) && parseInt(topCrit) >= 50)
await p.locator('select[aria-label="Criticality filter"]').selectOption({ index: 2 })
const kept = await p.locator('.act-row').count()
ok('the criticality filter keeps only activities critical that often', kept > 0 && (await p.locator('.act-row .sim-val:first-child').allInnerTexts()).filter(t => /%/.test(t)).every(t => parseInt(t) >= 10))
await p.locator('select[aria-label="Criticality filter"]').selectOption({ index: 0 })
await p.getByRole('button', { name: 'Risk statistics' }).click()
const download = p.waitForEvent('download')
await p.getByRole('button', { name: /Export view/ }).click()
const csv = readFileSync(await (await download).path(), 'utf8')
ok('the export names where each date came from', /Dates from/.test(csv) && /Recalculated by XERlock v\d+\.\d+\.\d+, not by P6/.test(csv))
ok('and carries what the file stored', /File's Start/.test(csv))

await nav(p, 'Activity table')
await p.getByRole('button', { name: 'As stored' }).click()
await p.locator('.recalc-banner').getByRole('button', { name: "Show the file's values" }).click()
ok('turning Recalculate off takes the stored columns with it, not leaving empty ones', (await p.locator('.stored-col').count()) === 0 && (await p.locator('.table-wrap .data-table thead th').count()) === 8)
ok('"Show the file\'s values" removes every mark', (await p.locator('.recalc-val').count()) === 0)
await nav(p, 'Gantt chart')
await p.waitForSelector('.g-bar')
ok('and the Gantt\'s', (await p.locator('.g-bar.recalc').count()) === 0)
await nav(p, 'Activity table')
await nav(p, 'Review')
ok('and the Review\'s statement goes with them', (await p.locator('.review .recalc-note').count()) === 0)
await nav(p, 'Activity table')
ok('and offers the recalculation again', /out of date/.test(await p.locator('.recalc-banner').innerText()))
ok('the file\'s stored date is back', (await row.locator('td').nth(6).innerText()).trim() === storedEnd)

if (errors.length) { console.log('FAIL  page errors:', errors.slice(0, 3)); failures.push('errors') }
await b.close()
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1) }
console.log('\nRecalculate mode: all checks pass.')
