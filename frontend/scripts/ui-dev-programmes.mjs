// The developer-only test programmes (backend/devprogrammes.py): where a server offers them, the dot after
// the version is a button that loads the current programme and its baseline and opens the comparison;
// where it does not (the public site), it is plain text and nothing on the page differs. It also needs
// a key: opened once as <site>/#dev=<key> it is kept in the browser; a stranger who has not got it, or has
// the wrong one, sees nothing different even on a server that has the programmes.
//
//   node scripts/ui-dev-programmes.mjs <url of a server with the programmes> <url of one without> [key]

import { chromium } from 'playwright'

const [WITH, WITHOUT, KEY = 'ci-test-key'] = process.argv.slice(2)
if (!WITH || !WITHOUT) { console.error('usage: ui-dev-programmes.mjs <url with> <url without> [key]'); process.exit(2) }
const failures = []
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + name); if (!cond) failures.push(name) }

const b = await chromium.launch()
const errors = []

const bare = await b.newPage({ viewport: { width: 1300, height: 900 } })
bare.on('pageerror', e => errors.push(e.message))
await bare.goto(WITHOUT); await bare.waitForTimeout(1200)
ok('where the server offers nothing the dot is plain text', (await bare.locator('.legal-notice .dev-dot').count()) === 0)
ok('and the notice still reads as before', (await bare.locator('.legal-notice').innerText()).replace(/\s+/g, ' ').includes('· AGPL-3.0'))

// A stranger, and someone with the wrong key, on a server that does have the programmes
const keyless = await b.newPage({ viewport: { width: 1300, height: 900 } })
await keyless.goto(WITH); await keyless.waitForTimeout(1200)
ok('without the key the dot is plain text even where the programmes are on', (await keyless.locator('.legal-notice .dev-dot').count()) === 0)
const asked = []
keyless.on('request', r => { if (r.url().includes('/api/dev/')) asked.push(r.url()) })
await keyless.reload(); await keyless.waitForTimeout(800)
ok('and the page does not even ask the server', asked.length === 0)
const wrong = await b.newPage({ viewport: { width: 1300, height: 900 } })
await wrong.goto(WITH + '#dev=not-the-key'); await wrong.waitForTimeout(1500)
ok('with the wrong key it is plain text too', (await wrong.locator('.legal-notice .dev-dot').count()) === 0)

const p = await b.newPage({ viewport: { width: 1300, height: 900 } })
p.on('pageerror', e => errors.push(e.message))
await p.goto(WITH + '#dev=' + encodeURIComponent(KEY)); await p.waitForTimeout(1500)
ok('the key is taken out of the address bar once kept', !(await p.evaluate(() => location.href)).includes('dev='))
const dot = p.locator('.legal-notice .dev-dot')
ok('with the key, where the server offers the programmes, the dot is a button', (await dot.count()) === 1)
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
