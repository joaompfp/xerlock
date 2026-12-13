// The last visual details: float as a bar from zero, open ends as a line with a hollow dot where it is open, the
// Review's score bar and milestone dumbbells beside its words, and the network's gesture icons on a first visit.
//
//   node scripts/ui-visual-details.mjs [url]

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

await nav('Review')
await p.waitForSelector('.rv-verdict')
const segs = await p.locator('.rv-score-bar .stack-seg').evaluateAll(els => els.map(e => e.getBoundingClientRect().width))
const whole = await p.locator('.rv-score-bar').evaluate(e => e.getBoundingClientRect().width)
ok('the Review draws its 100 points as one bar, beside the sentence', segs.length >= 2 && Math.abs(segs.reduce((t, w) => t + w, 0) - whole) < 3 && /points lost/.test(await p.locator('.rv-score-text').innerText()))
ok('and its milestones as dumbbells beside the dates', (await p.locator('.rv-table .rv-mv .db').count()) > 0)

await nav('Health check')
await p.waitForSelector('.health-section')
const open = async name => { const s = p.locator('.health-section', { hasText: name }).first(); if ((await s.locator('.section-body').count()) === 0) await s.locator('.section-head').click(); return s }
const oe = await open('Open Ends')
ok('an open end is a line with a hollow dot where it is open, and a name for it', (await oe.locator('.oe .oe-open').count()) > 0 && /not tied in/.test((await oe.locator('.oe').first().getAttribute('aria-label')) || ''))
const hf = await open('High Float')
ok('float is a bar out from zero, beside the number', (await hf.locator('.fb .fb-slack').count()) > 0)

await nav('Critical path')
await p.waitForSelector('.node')
ok('the network teaches its gestures with icons on a first visit', (await p.locator('.gesture-hint span').count()) === 3)

if (errors.length) { console.log('FAIL  page errors:', errors.slice(0, 3)); failures.push('errors') }
await b.close()
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1) }
console.log('\nVisual details: all checks pass.')
