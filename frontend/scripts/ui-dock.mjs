// The activity panel: Predecessors on the left, Successors on the right, docked under the view, and a row walks the programme.
//
//   node scripts/ui-dock.mjs [url]

import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

const BASE = process.argv[2] || 'http://localhost:8000/'
const SAMPLE = fileURLToPath(new URL('../../examples/sample-schedule.xer', import.meta.url))
const failures = []
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + name); if (!cond) failures.push(name) }

const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 1400, height: 900 } })
const errors = []
p.on('pageerror', e => errors.push(e.message))
await p.goto(BASE)
await p.setInputFiles('#fileInput', { name: 'sample.xer', mimeType: 'application/octet-stream', buffer: readFileSync(SAMPLE) })
await p.waitForSelector('.sb-item', { state: 'attached', timeout: 120000 })
const nav = label => p.locator('.sb-item', { hasText: label }).first().click()
const code = () => p.locator('.detail-dock .dock-code').innerText()

// Activity table
await nav('Activity table')
await p.waitForSelector('.act-row')
ok('nothing is open before an activity is chosen', (await p.locator('.detail-dock').count()) === 0)
await p.locator('.act-row', { hasText: 'CX-010' }).first().click()
await p.waitForSelector('.detail-dock')
ok('the table opens the panel for the activity', (await code()).trim() === 'CX-010')
await p.waitForTimeout(400)      // the slide-in
const tables = p.locator('.detail-dock .dock-rel')
ok('there are two tables, Predecessors and Successors', (await tables.count()) === 2 && /predecessors/i.test(await p.locator('.dock-side-title').first().innerText()) && /successors/i.test(await p.locator('.dock-side-title').nth(1).innerText()))
const [l, r] = [await p.locator('.dock-side').nth(0).boundingBox(), await p.locator('.dock-side').nth(1).boundingBox()]
ok('Predecessors are on the left and Successors on the right, side by side', l.x + l.width <= r.x + 1 && Math.abs(l.y - r.y) < 4)
const dock = await p.locator('.detail-dock').boundingBox()
ok('the panel is docked at the bottom of the window', Math.abs(dock.y + dock.height - 900) < 3)
ok('CX-010 has its three predecessors (CX-010 follows MEP-050, MEP-080, FIT-030)', (await tables.nth(0).locator('tbody tr').count()) === 3)
ok('a driving relationship is marked', (await tables.nth(0).locator('.dock-drv', { hasText: '●' }).count()) >= 1)
ok('the figures are on one line: duration, float, dates, status', /duration/i.test(await p.locator('.dock-figures').innerText()) && /float/i.test(await p.locator('.dock-figures').innerText()))
await tables.nth(1).locator('tbody tr').first().click()
ok('clicking a successor walks to it', (await code()).trim() === 'CX-020')
await tables.nth(0).locator('tbody tr').first().click()
ok('and clicking its predecessor walks back', (await code()).trim() === 'CX-010')
ok('the table has no notes tab: nothing typed there would be kept', (await p.locator('.dock-tabs').count()) === 0)
await p.locator('.detail-dock .dock-close').click()
await p.waitForSelector('.detail-dock', { state: 'detached', timeout: 3000 }).catch(() => {})
ok('the close button closes it', (await p.locator('.detail-dock').count()) === 0)

// Gantt
await nav('Gantt chart')
await p.getByRole('button', { name: 'Expand all WBS' }).click()
await p.waitForSelector('.g-label:not(.g-label-wbs)')
await p.locator('.g-label', { hasText: 'MEP-060' }).first().click()
await p.waitForSelector('.detail-dock')
ok('the Gantt opens the same panel', (await code()).trim() === 'MEP-060')
ok('it has a Notes tab here', (await p.locator('.dock-tabs button', { hasText: 'Notes' }).count()) === 1)
await p.locator('.detail-dock .dock-rel').nth(1).locator('tbody tr').first().click()
ok('a row selects that activity in the chart too', (await code()).trim() === 'MEP-080' && (await p.locator('.g-label.selected', { hasText: 'MEP-080' }).count()) === 1)
await p.locator('.dock-tabs button', { hasText: 'Notes' }).click()
ok('Notes shows the note editor', (await p.locator('.detail-dock textarea').count()) >= 1)
await p.locator('.detail-dock textarea').first().fill('draft note')
await p.locator('.dock-tabs button', { hasText: 'Relationships' }).click()
await p.locator('.dock-tabs button', { hasText: 'Notes' }).click()
ok('a note being typed survives a look at the relationships', (await p.locator('.detail-dock textarea').first().inputValue()) === 'draft note')
ok('the notes area scrolls inside the fixed-height panel', await p.evaluate(() => getComputedStyle(document.querySelector('.dock-notes')).overflowY === 'auto'))
await p.locator('.dock-tabs button', { hasText: 'Relationships' }).click()
ok('and Relationships brings the tables back', (await p.locator('.detail-dock .dock-rel').count()) === 2)

// Health check: a long page, and the panel still pins to the bottom of the window
await nav('Health check')
await p.waitForSelector('.health-section tbody tr')
await p.locator('.health-section tbody tr').first().click()
await p.waitForSelector('.detail-dock')
await p.waitForTimeout(400)
const hd = await p.locator('.detail-dock').boundingBox()
ok('Health check opens the panel, pinned to the bottom of the window', Math.abs(hd.y + hd.height - 900) < 3)
ok('with both tables', (await p.locator('.detail-dock .dock-rel').count()) === 2)
await p.locator('.detail-dock .dock-close').click()

// Narrow window: the tables stack
await nav('Gantt chart')
await p.locator('.g-label', { hasText: 'MEP-060' }).first().click()
await p.waitForSelector('.detail-dock .dock-rel')
await p.setViewportSize({ width: 800, height: 900 })
await p.waitForTimeout(300)
const [l2, r2] = [await p.locator('.dock-side').nth(0).boundingBox(), await p.locator('.dock-side').nth(1).boundingBox()]
ok('on a narrow window the tables stack', r2.y > l2.y)

await b.close()
ok('no page errors', errors.length === 0)
if (failures.length) { console.log(`\n${failures.length} check(s) failed`); process.exit(1) }
console.log('\nActivity panel: all checks pass.')
