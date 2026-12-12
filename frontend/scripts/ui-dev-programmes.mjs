// The developer-only test programmes (backend/devprogrammes.py): where a server offers them, the dot after
// the version is a button that loads the current programme and its baseline and opens the comparison;
// where it does not (the public site), it is plain text and nothing on the page differs.
//
//   node scripts/ui-dev-programmes.mjs <url of a server with the programmes> <url of one without>

import { chromium } from 'playwright'

const [WITH, WITHOUT] = process.argv.slice(2)
if (!WITH || !WITHOUT) { console.error('usage: ui-dev-programmes.mjs <url with> <url without>'); process.exit(2) }
const failures = []
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + name); if (!cond) failures.push(name) }

const b = await chromium.launch()
const errors = []

const bare = await b.newPage({ viewport: { width: 1300, height: 900 } })
bare.on('pageerror', e => errors.push(e.message))
await bare.goto(WITHOUT); await bare.waitForTimeout(1200)
ok('where the server offers nothing the dot is plain text', (await bare.locator('.legal-notice .dev-dot').count()) === 0)
ok('and the notice still reads as before', (await bare.locator('.legal-notice').innerText()).replace(/\s+/g, ' ').includes('· AGPL-3.0'))

const p = await b.newPage({ viewport: { width: 1300, height: 900 } })
p.on('pageerror', e => errors.push(e.message))
await p.goto(WITH); await p.waitForTimeout(1200)
const dot = p.locator('.legal-notice .dev-dot')
ok('where the server offers the programmes the dot is a button', (await dot.count()) === 1)
ok('it says what it does on hover', (await dot.getAttribute('title')) === 'Load the test programmes')
ok('it looks like the separator it replaces', (await dot.innerText()) === '·')
await dot.click()
await p.waitForSelector('.scorecard', { timeout: 60000 })
ok('clicking it opens the comparison', (await p.locator('.sb-item.active').innerText()).includes('Compare'))
ok('the current programme is loaded', (await p.locator('.sb-proj-name').innerText()).trim().length > 0)
ok('the baseline is the other file', (await p.locator('.view-bar .strip-sub').first().innerText()).includes('"Before v1.xer"'))
ok('the sidebar has the same dot for loading again', (await p.locator('.sb-legal .dev-dot').count()) === 1)
await p.locator('.sb-legal .dev-dot').click(); await p.waitForSelector('.scorecard', { timeout: 60000 }); await p.waitForTimeout(500)
ok('and it works from there too', (await p.locator('.sb-item.active').innerText()).includes('Compare'))

if (errors.length) { console.log('FAIL  page errors:', errors.slice(0, 3)); failures.push('errors') }
await b.close()
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1) }
console.log('\nDev programmes: all checks pass.')
