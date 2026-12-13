// The Health check says its verdict in pictures as well as words: the 100 points as one bar (what each failing
// check cost), a bar against the target on each failing card, and the relationship mix as one bar with the DCMA
// target marked. The words stay beside them.
//
//   node scripts/ui-health-visuals.mjs [url]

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
await p.locator('.sb-item', { hasText: 'Health check' }).first().click()
await p.waitForSelector('.hc-results')

const failing = await p.locator('.hc-fail-card').count()
ok('the sample has failing checks to draw', failing > 0)
const bar = p.locator('.hc-score-bar')
ok('the 100 points are one bar, one segment per failing check that costs points', (await bar.locator('.hc-score-seg').count()) >= 1 && (await bar.locator('.hc-score-seg').count()) <= failing)
ok('the bar has a text alternative that says what was lost', /points lost|costs all/.test(await p.locator('.hc-lost-summary').innerText()))
const widths = await bar.locator('.hc-score-seg, .hc-score-kept').evaluateAll(els => els.reduce((t, e) => t + e.getBoundingClientRect().width, 0))
const total = await bar.evaluate(e => e.getBoundingClientRect().width)
ok('what was lost and what is left fill the bar exactly', Math.abs(widths - total) < 3)
ok('a failing check against a target gets a bar with the target marked', (await p.locator('.hc-fail-card .bullet .bullet-tick').count()) > 0)
ok('each bar has a name for assistive technology', /target/.test((await p.locator('.hc-fail-card .bullet').first().getAttribute('aria-label')) || ''))
await p.locator('.hc-score-seg').first().click()
ok('a segment opens the section it is about', (await p.locator('.section-body:visible').count()) >= 1)

if ((await p.locator('.rel-stack').count()) === 0) await p.locator('.health-section .section-head', { hasText: 'Relationship' }).click()
await p.waitForSelector('.rel-stack')
ok('the relationship mix is one bar with the DCMA target marked', (await p.locator('.rel-stack .stack-tick').count()) === 1)
ok('and still says the figure in words', /\d+% Finish-to-Start/.test(await p.locator('.health-section .section-note').first().innerText()))

if (errors.length) { console.log('FAIL  page errors:', errors.slice(0, 3)); failures.push('errors') }
await b.close()
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1) }
console.log('\nHealth visuals: all checks pass.')
