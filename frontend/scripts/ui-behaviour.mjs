// Behaviour of the app shell in a real browser: the sidebar's export menu (opens, closes on a click
// elsewhere and on Escape, downloads), theme switch, navigation, the Gantt legend teleported into the
// sidebar, collapsing it, the compare marker, "Load another file", and the phone menu. The UI audit
// checks layout and accessibility; this checks that the controls still do what they say, which a
// screenshot cannot. It fails on any check or on any console error.
//
//   node scripts/ui-behaviour.mjs [url]
//
// The url is a running server build (default http://localhost:8000/).

import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'

const BASE = process.argv[2] || 'http://localhost:8000/'
const SAMPLE = fileURLToPath(new URL('../../examples/sample-schedule.xer', import.meta.url))
const SAMPLE_XML = fileURLToPath(new URL('../../examples/sample-schedule.xml', import.meta.url))
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 1300, height: 800 }, acceptDownloads: true })
const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' || m.type()==='warning') errors.push(m.text()) })
await p.goto(BASE)
await p.setInputFiles('#fileInput', SAMPLE)
await p.waitForSelector('.sb-item', { state: 'attached' })
const failures = []
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + name); if (!cond) failures.push(name) }
// export menu
await p.getByRole('button', { name: /^Export/ }).click(); ok('export menu opens', await p.locator('.popover-menu').isVisible())
await p.mouse.click(700, 400); await p.waitForTimeout(150); ok('click outside closes it', !(await p.locator('.popover-menu').count()))
await p.getByRole('button', { name: /^Export/ }).click(); await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok('Escape closes it', !(await p.locator('.popover-menu').count()))
await p.getByRole('button', { name: /^Export/ }).click()
const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.getByRole('button', { name: 'Review document (.json)' }).click()])
ok('JSON export downloads (' + dl.suggestedFilename() + ')', /\.json$/.test(dl.suggestedFilename()))
ok('menu closes after choosing', !(await p.locator('.popover-menu').count()))
await p.waitForTimeout(2300); ok('export button back to idle', (await p.getByRole('button', { name: /^Export/ }).innerText()).startsWith('Export'))
// review-notes button hidden without notes; disabled 'Review report' with none
await p.getByRole('button', { name: /^Export/ }).click(); ok('Review report disabled with no notes', await p.getByRole('button', { name: 'Review report (.xlsx)' }).isDisabled()); await p.keyboard.press('Escape')
// theme
await p.locator('.sb-theme button', { hasText: 'Dark' }).click(); ok('dark theme applied', (await p.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'dark')
await p.locator('.sb-theme button', { hasText: 'Light' }).click(); ok('light theme applied', (await p.evaluate(() => document.documentElement.getAttribute('data-theme'))) !== 'dark')
// nav
await p.locator('.sb-item', { hasText: 'Health check' }).click(); await p.waitForTimeout(400); ok('nav selects Health check', await p.locator('.sb-item.active', { hasText: 'Health check' }).count() === 1)
ok('health score shown in nav', await p.locator('.sb-score').count() === 1)
// legend teleport target still receives the Gantt legend
await p.locator('.sb-item', { hasText: 'Gantt chart' }).click(); await p.waitForTimeout(700); ok('Gantt legend teleports into the sidebar', (await p.locator('#sb-legend *').count()) > 0)
// free text boxes on the Gantt: add, type, drag, recolour, edit again, remove, and an empty one vanishes
await p.getByRole('button', { name: 'Add a text box to the chart' }).click(); await p.waitForTimeout(250)
ok('adding a text box opens its editor, focused', await p.locator('.g-textbox-edit').evaluate(el => el === document.activeElement).catch(() => false))
await p.keyboard.type('Check lead time'); await p.mouse.click(700, 700); await p.waitForTimeout(250)
ok('leaving the editor keeps the text', (await p.locator('.g-textbox .g-callout-text').first().innerText()) === 'Check lead time')
const box = p.locator('.g-textbox').first(); const before = await box.boundingBox()
const grip = await box.locator('.g-callout-text').boundingBox()
await p.mouse.move(grip.x + 5, grip.y + 5); await p.mouse.down(); await p.mouse.move(grip.x + 95, grip.y + 65, { steps: 8 })
const midway = await box.boundingBox()
ok('the box follows the pointer while dragging', Math.abs(midway.x - before.x - 90) < 4 && Math.abs(midway.y - before.y - 60) < 4)
await p.mouse.up(); await p.waitForTimeout(250)
const after = await p.locator('.g-textbox').first().boundingBox()
ok('dropping keeps it there', Math.abs(after.x - before.x - 90) < 4 && Math.abs(after.y - before.y - 60) < 4)
const colour0 = await p.locator('.g-textbox').first().getAttribute('class')
await p.locator('.g-textbox .mk-swatch-sm').first().click(); await p.waitForTimeout(150)
ok('the swatch changes its colour', (await p.locator('.g-textbox').first().getAttribute('class')) !== colour0)
await p.locator('.g-textbox').first().dblclick(); await p.waitForTimeout(200)
ok('double-click edits it again', await p.locator('.g-textbox-edit').count() === 1)
await p.locator('.g-textbox-edit').fill(''); await p.mouse.click(700, 700); await p.waitForTimeout(250)
ok('emptying the text removes the box', await p.locator('.g-textbox').count() === 0)
await p.getByRole('button', { name: 'Add a text box to the chart' }).click(); await p.keyboard.type('x'); await p.mouse.click(700, 700); await p.waitForTimeout(200)
await p.locator('.g-textbox .g-callout-x').first().click(); await p.waitForTimeout(200)
ok('the cross removes a box', await p.locator('.g-textbox').count() === 0)
// collapse / rail
await p.getByRole('button', { name: 'Hide the sidebar' }).click(); await p.waitForTimeout(300); ok('sidebar collapses', await p.locator('.app-shell.sb-collapsed').count() === 1)
await p.getByRole('button', { name: 'Show the sidebar' }).click(); await p.waitForTimeout(300); ok('rail restores it', await p.locator('.app-shell.sb-collapsed').count() === 0)
// compare dot
await p.locator('.sb-item', { hasText: 'Compare' }).click(); await p.setInputFiles('#compareFileInput', SAMPLE_XML); await p.waitForSelector('.scorecard', { timeout: 60000 }); ok('compare marker in nav', await p.locator('.sb-dot').count() === 1)
// load another
await p.getByRole('button', { name: 'Load another file' }).click(); await p.waitForTimeout(400); ok('Load another file returns to the upload page', await p.locator('.upload-screen').count() === 1)
// phone: menu opens, selecting closes it
const q = await b.newPage({ viewport: { width: 420, height: 800 } })
await q.goto(BASE); await q.setInputFiles('#fileInput', SAMPLE); await q.waitForSelector('.nav-toggle', { state: 'attached' })
await q.locator('.nav-toggle').click(); await q.waitForTimeout(300); ok('phone menu opens', await q.locator('.sidebar.open').count() === 1)
await q.locator('.sb-item', { hasText: 'WBS tree' }).click(); await q.waitForTimeout(400); ok('selecting closes the phone menu', await q.locator('.sidebar.open').count() === 0)
if (errors.length) { console.log('FAIL  console errors or warnings:', errors.slice(0, 4)); failures.push('console') }
await b.close()
if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1) }
console.log('\nShell behaviour: all checks pass.')
