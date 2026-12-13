// The first visit: what the tool does as six tiles, the privacy promise as three chips (the full sentence one tap
// away, and the exceptions never hidden), and after the sample is first opened a "Start here" row that shows once.
//
//   node scripts/ui-onboarding.mjs [url]

import { chromium } from 'playwright'

const BASE = process.argv[2] || 'http://localhost:8000/'
const failures = []
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + name); if (!cond) failures.push(name) }

const b = await chromium.launch()
const errors = []
const ctx = await b.newContext({ viewport: { width: 1300, height: 900 } })
const p = await ctx.newPage()
p.on('pageerror', e => errors.push(e.message))
await p.goto(BASE)
ok('what the tool does is six tiles, not a sentence', (await p.locator('.feature-tiles li').count()) === 6)
ok('the privacy promise is three chips', (await p.locator('.privacy-chips li:not(.privacy-more)').count()) === 3)
ok('and the full sentence is there for a newcomer', /never uploaded/i.test(await p.locator('.upload-card').innerText()))
ok('the licence is no longer a paragraph of its own', (await p.locator('p.hint', { hasText: 'Open source under the AGPL' }).count()) === 0)

await p.getByRole('button', { name: /Load the sample project/ }).click()
await p.waitForSelector('.start-here', { timeout: 120000 })
ok('opening the sample for the first time shows "Start here"', (await p.locator('.start-here .start-chip').count()) === 3)
await p.locator('.start-here .start-chip', { hasText: 'Health check' }).click()
ok('a link goes there and the row goes away', (await p.locator('.start-here').count()) === 0 && /Health check/.test(await p.locator('.topbar-title').innerText()))

// Another visit (a new tab of the same browser: storage is kept, the open file is not).
const q = await ctx.newPage()
q.on('pageerror', e => errors.push(e.message))
await q.goto(BASE)
await q.getByRole('button', { name: /Load the sample project/ }).click()
await q.waitForSelector('.sb-item', { state: 'attached', timeout: 120000 })
await q.waitForTimeout(400)
ok('and does not come back', (await q.locator('.start-here').count()) === 0)

// A returning visitor (Explain folded): the same promise, the sentence behind a "?".
const r = await ctx.newPage()
await r.goto(BASE)
await r.evaluate(() => localStorage.setItem('schedule-app:explain', 'off'))
await r.reload()
ok('a returning visitor sees the chips and a "?" for the sentence', (await r.locator('.privacy-chips .info-btn').count()) === 1)
await r.locator('.privacy-chips .info-btn').click()
ok('which opens the full sentence in place', /parsed on this computer/i.test(await r.locator('.privacy-chips .info-panel').innerText()))

if (errors.length) { console.log('FAIL  page errors:', errors.slice(0, 3)); failures.push('errors') }
await b.close()
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1) }
console.log('\nOnboarding: all checks pass.')
