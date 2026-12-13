// Charts that carry their own annotations instead of a sentence beside them: the risk histogram marks the plan, the
// percentiles and the target on its axis; the milestone tracker draws each move as a dumbbell on one shared axis; the
// what-if draws each start move as a bar from a centre line. The numbers stay beside every one of them as words.
//
//   node scripts/ui-chart-annotations.mjs [url]

import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

const BASE = process.argv[2] || 'http://localhost:8000/'
const SAMPLE = fileURLToPath(new URL('../../examples/sample-schedule.xer', import.meta.url))
const failures = []
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + name); if (!cond) failures.push(name) }

const b = await chromium.launch()
const errors = []
const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage()
p.on('pageerror', e => errors.push(e.message))
await p.goto(BASE)
await p.setInputFiles('#fileInput', { name: 'sample.xer', mimeType: 'application/octet-stream', buffer: readFileSync(SAMPLE) })
await p.waitForSelector('.sb-item', { state: 'attached', timeout: 120000 })
const nav = label => p.locator('.sb-item', { hasText: label }).first().click()

await nav('Progress')
await p.waitForSelector('.progress-table')
const rows = await p.locator('.progress-table tbody tr.jump-row').count()
const dumbbells = await p.locator('.progress-table .db').count()
ok('each milestone with a target and a forecast is a dumbbell on one axis', rows > 0 && dumbbells > 0 && dumbbells <= rows)
ok('each dumbbell says its dates in words for assistive technology', /Target .*forecast /.test((await p.locator('.progress-table .db').first().getAttribute('aria-label')) || ''))

await nav('Risk simulation')
await p.getByRole('button', { name: 'Run simulation' }).click()
await p.waitForSelector('.hist-line', { timeout: 180000 })
const labels = await p.locator('.hist-mark').allInnerTexts()
ok('the histogram marks the percentiles', ['P50', 'P80', 'P90'].every(l => labels.includes(l)))
ok('and the plan', labels.includes('Plan'))
ok('each mark is a line through the bars with its label in a row below', (await p.locator('.hist-line').count()) === labels.length)
ok('the chart says the same in words', /P50 .*P80 .*P90/.test((await p.locator('.hist').getAttribute('aria-label')) || ''))
const boxes = await p.locator('.hist-mark').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.top] }))
let overlap = false
for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (boxes[i][2] === boxes[j][2] && boxes[i][0] < boxes[j][1] && boxes[j][0] < boxes[i][1]) overlap = true
ok('no two labels print over each other', !overlap)

await nav('What-if')
await p.locator('.wi-select').first().selectOption('set_duration')
await p.locator('.wi-code').first().fill('EW-030')
await p.locator('.wi-num').first().fill('15')
await p.getByRole('button', { name: 'Run what-if' }).click()
await p.waitForSelector('.wi-table .delta', { timeout: 120000 })
ok('each start move is a bar out from a centre line, beside the number', (await p.locator('.wi-table .delta').count()) === (await p.locator('.wi-table tbody tr').count()) && (await p.locator('.wi-table .delta-bar').count()) > 0)

if (errors.length) { console.log('FAIL  page errors:', errors.slice(0, 3)); failures.push('errors') }
await b.close()
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1) }
console.log('\nChart annotations: all checks pass.')
