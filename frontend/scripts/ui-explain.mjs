// The Explain layer (utils/explain.ts): the one-line definitions under each section are words for a newcomer,
// fold behind a "?" that opens them in place (keyboard and touch friendly) when switched off, are remembered,
// and fold by themselves once a first file has been closed.
//
//   node scripts/ui-explain.mjs [url]

import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

const BASE = process.argv[2] || 'http://localhost:8000/'
const SAMPLE = fileURLToPath(new URL('../../examples/sample-schedule.xer', import.meta.url))
const failures = []
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + name); if (!cond) failures.push(name) }

const b = await chromium.launch()
const errors = []
const ctx = await b.newContext({ viewport: { width: 390, height: 800 } })
const p = await ctx.newPage()
p.on('pageerror', e => errors.push(e.message))
await p.goto(BASE)
await p.setInputFiles('#fileInput', { name: 'sample.xer', mimeType: 'application/octet-stream', buffer: readFileSync(SAMPLE) })
await p.waitForSelector('.sb-item', { state: 'attached', timeout: 120000 })
await p.locator('.nav-toggle').click()   // the navigation is a drawer on a phone
await p.locator('.sb-item', { hasText: 'Health check' }).first().click()
await p.waitForSelector('.health-section')
const words = async () => (await p.locator('.health-wrap').innerText()).split(/\s+/).filter(Boolean).length

ok('a browser that never chose sees the definitions', (await p.locator('.health-section .section-hint:visible').count()) > 5)
const wordsOn = await words()
await p.locator('.explain-toggle').click()
ok('switching Explain off folds every definition', (await p.locator('.health-section .section-hint:visible').count()) === 0)
const wordsOff = await words()
console.log(`      visible words in the Health check at 390px: ${wordsOn} -> ${wordsOff}`)
ok('and the screen carries clearly less text', wordsOff < wordsOn * 0.8)
const tips = p.locator('.health-section .info-btn')
ok('each section offers a "?" with a name for assistive technology', (await tips.count()) > 5 && /Explain/.test(await tips.first().locator('svg').getAttribute('aria-label')))
await tips.first().focus()
await p.keyboard.press('Enter')
ok('a "?" opens its definition in place, from the keyboard', (await tips.first().getAttribute('aria-expanded')) === 'true' && (await p.locator('.section-hint-panel:visible').count()) === 1)
await tips.first().click()
ok('and closes it again', (await p.locator('.section-hint-panel').count()) === 0)
ok('the choice is remembered', (await p.evaluate(() => localStorage.getItem('schedule-app:explain'))) === 'off')
await p.locator('.explain-toggle').click()
ok('switching it on brings them back', (await p.locator('.health-section .section-hint:visible').count()) > 5)

// A fresh browser folds the definitions once its first file is closed.
const p2 = await (await b.newContext({ viewport: { width: 1200, height: 800 } })).newPage()
await p2.goto(BASE)
await p2.setInputFiles('#fileInput', { name: 'sample.xer', mimeType: 'application/octet-stream', buffer: readFileSync(SAMPLE) })
await p2.waitForSelector('.sb-item', { state: 'attached', timeout: 120000 })
ok('nothing is stored before a choice', (await p2.evaluate(() => localStorage.getItem('schedule-app:explain'))) === null)
await p2.getByRole('button', { name: 'Load another file' }).click()
ok('closing the first file folds the definitions', (await p2.evaluate(() => localStorage.getItem('schedule-app:explain'))) === 'off')

if (errors.length) { console.log('FAIL  page errors:', errors.slice(0, 3)); failures.push('errors') }
await b.close()
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1) }
console.log('\nExplain layer: all checks pass.')
