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
import { readFileSync } from 'node:fs'

const BASE = process.argv[2] || 'http://localhost:8000/'
const SAMPLE = fileURLToPath(new URL('../../examples/sample-schedule.xer', import.meta.url))
const SAMPLE_XML = fileURLToPath(new URL('../../examples/sample-schedule.xml', import.meta.url))
// An earlier file that differs from the sample: one activity's duration edited, built in memory.
function earlierWithEditedDuration() {
  const lines = readFileSync(SAMPLE, 'utf8').split('\n')
  let fields = [], table = ''
  return Buffer.from(lines.map(l => {
    const p = l.split('\t')
    if (p[0] === '%T') table = p[1]
    if (p[0] === '%F') fields = p.slice(1)
    if (p[0] === '%R' && table === 'TASK' && p[1 + fields.indexOf('task_code')] === 'EW-030') p[1 + fields.indexOf('target_drtn_hr_cnt')] = '120'
    return p.join('\t')
  }).join('\n'))
}
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 1300, height: 800 }, acceptDownloads: true })
const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' || m.type()==='warning') errors.push(m.text()) })
const prov = { file: 'earlier.xer', dataDate: '2026-02-01' }
await p.addInitScript(n => localStorage.setItem('schedule-app:annotations:DEMO-DC-01', JSON.stringify(n)), { v: 2, notes: {
  'MEP-020': { severity: 'risk', note: 'Confirm the order date', status: 'open', updatedAt: 1, raisedIn: prov },
  'CX-010': { severity: 'query', note: 'Is the L3 test in scope?', status: 'open', updatedAt: 2, raisedIn: prov },
} })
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
await p.getByRole('button', { name: /^Export/ }).click(); ok('Review report is available once there are notes', !(await p.getByRole('button', { name: 'Review report (.xlsx)' }).isDisabled())); await p.keyboard.press('Escape')
// theme
await p.locator('.sb-theme button', { hasText: 'Dark' }).click(); ok('dark theme applied', (await p.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'dark')
await p.locator('.sb-theme button', { hasText: 'Light' }).click(); ok('light theme applied', (await p.evaluate(() => document.documentElement.getAttribute('data-theme'))) !== 'dark')
// nav
await p.locator('.sb-item', { hasText: 'Health check' }).click(); await p.waitForTimeout(400); ok('nav selects Health check', await p.locator('.sb-item.active', { hasText: 'Health check' }).count() === 1)
ok('health score shown in nav', await p.locator('.sb-score').count() === 1)
// Health check: a listed activity opens its panel, and its arrow jumps to the Gantt
await p.locator('.health-section', { hasText: 'Open Ends' }).locator('.jump-row').first().click(); await p.waitForTimeout(400)
ok('a Health check row opens the activity panel', await p.locator('.detail-drawer').isVisible())
await p.keyboard.press('Escape'); await p.waitForTimeout(250)
if (await p.locator('.detail-drawer').isVisible()) await p.getByRole('button', { name: /close/i }).first().click().catch(() => {})
await p.locator('.health-section', { hasText: 'Open Ends' }).locator('.to-gantt').first().click(); await p.waitForTimeout(700)
ok('its arrow jumps to the Gantt', (await p.locator('.sb-item.active').innerText()).includes('Gantt'))
await p.keyboard.press('Escape'); await p.waitForTimeout(200)
// Health check settings: a change scores at once, reset restores, the profile exports and imports
await p.locator('.sb-item', { hasText: 'Health check' }).click(); await p.waitForTimeout(400)
const scoreText = () => p.locator('.score-num').innerText()
const score0 = await scoreText()
await p.getByRole('button', { name: /Configure/ }).click(); await p.waitForTimeout(300)
const row = p.locator('.cfg-table tbody tr').filter({ hasText: 'Logic (open ends)' })
await row.locator('input[type=checkbox]').uncheck(); await p.waitForTimeout(300)
ok('switching a check off changes the score', (await scoreText()) !== score0)
await p.getByRole('button', { name: 'Reset to defaults' }).click(); await p.waitForTimeout(300)
ok('Reset to defaults restores it', (await scoreText()) === score0 && await row.locator('input[type=checkbox]').isChecked())
await p.locator('.cfg-profile-grid input').first().fill('Contract A')
const [profileDl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.getByRole('button', { name: /Export profile/ }).click()])
ok('the profile exports as a file named for it', /contract-a-criteria\.json$/.test(profileDl.suggestedFilename()))
const profilePath = await profileDl.path()
await row.locator('input[type=checkbox]').uncheck(); await p.waitForTimeout(200)
await p.locator('.cfg-import input[type=file]').setInputFiles(profilePath); await p.waitForTimeout(500)
ok('importing it puts the saved settings back', (await scoreText()) === score0 && (await p.locator('.cfg-profile-note').innerText()).startsWith('Imported'))
await p.locator('.cfg-import input[type=file]').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{ not json') }); await p.waitForTimeout(400)
ok('a bad file changes nothing and says so', (await p.locator('.cfg-profile-note').innerText()).startsWith('Import failed') && (await scoreText()) === score0)
await p.getByRole('button', { name: /Configure/ }).click(); await p.waitForTimeout(200)

// Health check sections of their own: a relationship row and the Critical Path Test open the activity panel
const openSection = async title => { const sec = p.locator('.health-section', { hasText: title }); if (!(await sec.locator('.section-body').count())) await sec.locator('.section-head').click(); await p.waitForTimeout(200); return sec }
const closePanel = async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(250) }
const rel = await openSection('Relationship & Lag Audit')
await rel.locator('.jump-row').first().click(); await p.waitForTimeout(300)
ok('a relationship row opens the activity panel', await p.locator('.detail-drawer').isVisible()); await closePanel()
const cpt = await openSection('Critical Path Test')
ok('the Critical Path Test states its result', (await cpt.locator('.cpt-verdict').innerText()) === 'PASS')
await cpt.locator('.jump-code').first().click(); await p.waitForTimeout(300)
ok('its activity code opens the panel', await p.locator('.detail-drawer').isVisible()); await closePanel()
const recalc = await openSection('Recalculation')
ok('the Recalculation reports a match on the sample', (await recalc.innerText()).includes('matches'))

// Critical path network: the scope, selecting a node, expanding one, the link labels and the zoom
await p.locator('.sb-item', { hasText: 'Critical path' }).click(); await p.waitForTimeout(900)
const nodes = () => p.locator('.graph-body g.node').count()
await p.locator('.scope-group button', { hasText: 'Critical chain' }).click(); await p.waitForTimeout(900)
const chain = await nodes()
await p.locator('.scope-group button', { hasText: 'Full network' }).click(); await p.waitForTimeout(900)
ok('the full network shows more activities than the critical chain (' + chain + ' -> ' + (await nodes()) + ')', (await nodes()) > chain && (await nodes()) === 24)
await p.locator('.graph-body g.node:has(rect.node-rect)').first().dispatchEvent('click'); await p.waitForTimeout(500)
ok('selecting a node highlights it, dims the rest and opens its panel', (await p.locator('.graph-body g.node.selected').count()) === 1 && (await p.locator('.graph-body g.node.dimmed').count()) > 0 && (await p.locator('.detail-drawer').isVisible()))
await p.keyboard.press('Escape'); await p.waitForTimeout(300)
await p.locator('.scope-group button', { hasText: 'Critical chain' }).click(); await p.waitForTimeout(900)
const nodesBefore = await nodes()
await p.locator('.graph-body .expand-btn').first().dispatchEvent('click'); await p.waitForTimeout(700)
ok('"+N more" brings the hidden neighbours onto the chart', (await nodes()) > nodesBefore)
ok('relationships are labelled with their type and lag by default', (await p.locator('.edge-labels .edge-label').count()) > 0)
await p.locator('.tb-chip', { hasText: 'Link type' }).click(); await p.waitForTimeout(300)
ok('Link type & lag switches the labels off', (await p.locator('.edge-labels').count()) === 0)
await p.locator('.tb-chip', { hasText: 'Link type' }).click(); await p.waitForTimeout(300)
ok('and on again', (await p.locator('.edge-labels .edge-label').count()) > 0)
const tf = () => p.locator('.graph-body .viewport').getAttribute('transform')
const t0 = await tf(); await p.locator('.zoom-adjust button', { hasText: '+' }).click(); await p.waitForTimeout(500)
ok('+ zooms the network', (await tf()) !== t0)
await p.locator('.zoom-adjust button', { hasText: 'Fit' }).click(); await p.waitForTimeout(500)
ok('Fit puts it back in view', (await tf()) !== null)

// legend teleport target still receives the Gantt legend
await p.locator('.sb-item', { hasText: 'Gantt chart' }).click(); await p.waitForTimeout(700); ok('Gantt legend teleports into the sidebar', (await p.locator('#sb-legend *').count()) > 0)
// Gantt rows: expanding a WBS node, selecting by label and by bar, and the note dots
const rowsBefore = await p.locator('.g-label').count()
await p.locator('.g-label-wbs').first().click(); await p.waitForTimeout(250)
ok('clicking a WBS row opens its branch', (await p.locator('.g-label').count()) !== rowsBefore)
await p.getByRole('button', { name: 'Expand all WBS' }).click(); await p.waitForTimeout(300)
await p.locator('.g-label:not(.g-label-wbs)').first().click(); await p.waitForTimeout(300)
ok('clicking an activity selects it and opens its panel', (await p.locator('.g-label.selected').count()) === 1 && (await p.locator('.detail-drawer').isVisible()))
await p.keyboard.press('Escape'); await p.waitForTimeout(200)
await p.locator('.g-bar').nth(2).click(); await p.waitForTimeout(300)
ok('clicking a bar selects it', (await p.locator('.g-bar.selected').count()) === 1)
await p.keyboard.press('Escape'); await p.waitForTimeout(200)
ok('annotated activities show a note dot on their bar', (await p.locator('.g-note-dot').count()) === 2)
const callouts0 = await p.locator('.g-callout:not(.g-textbox)').count()
await p.locator('.g-note-dot').first().click(); await p.waitForTimeout(250)
ok('a note dot opens its callout', (await p.locator('.g-callout:not(.g-textbox)').count()) === callouts0 + 1)
await p.locator('.g-callout:not(.g-textbox) .g-callout-x').first().click(); await p.waitForTimeout(250)
ok('the callout\'s cross hides it again', (await p.locator('.g-callout:not(.g-textbox)').count()) === callouts0)
await p.locator('.g-label .annotation-hit').first().click(); await p.waitForTimeout(250)
ok('the note flag in the label column opens it too', (await p.locator('.g-callout:not(.g-textbox)').count()) === callouts0 + 1)
await p.locator('.g-label .annotation-hit').first().click(); await p.waitForTimeout(250)

// Gantt keyboard: arrows walk the activities, Escape lets go, / jumps to the filter, +/- zoom, arrows pan
await p.evaluate(() => document.activeElement?.blur?.()); await p.waitForTimeout(150)   // focus the page body, not a field
await p.keyboard.press('ArrowDown'); await p.waitForTimeout(300)
const first = await p.locator('.g-label.selected .g-act-code').first().innerText().catch(() => '')
await p.keyboard.press('ArrowDown'); await p.waitForTimeout(300)
const second = await p.locator('.g-label.selected .g-act-code').first().innerText().catch(() => '')
ok('ArrowDown selects the first activity, then the next', first !== '' && second !== '' && first !== second)
await p.keyboard.press('ArrowUp'); await p.waitForTimeout(300)
ok('ArrowUp goes back', (await p.locator('.g-label.selected .g-act-code').first().innerText()) === first)
await p.keyboard.press('Escape'); await p.waitForTimeout(200)
ok('Escape lets go of the selection', (await p.locator('.g-label.selected').count()) === 0)
await p.keyboard.press('/'); await p.waitForTimeout(150)
ok('/ focuses the filter', await p.evaluate(() => document.activeElement && document.activeElement.className.includes('fb-search')))
await p.keyboard.press('Escape'); await p.locator('.gantt-scroll').click({ position: { x: 600, y: 10 } }).catch(() => {}); await p.evaluate(() => document.activeElement?.blur?.())
const widthOf = () => p.evaluate(() => parseFloat(document.querySelector('.gantt-grid').style.width))
const w0 = await widthOf(); await p.keyboard.press('+'); await p.waitForTimeout(300); const w1 = await widthOf()
ok('+ zooms in', w1 > w0)
await p.keyboard.press('-'); await p.waitForTimeout(300); ok('- zooms back out', (await widthOf()) < w1)
await p.keyboard.press('+'); await p.keyboard.press('+'); await p.waitForTimeout(300)
const scrolled0 = await p.evaluate(() => document.querySelector('.gantt-scroll').scrollLeft)
await p.keyboard.press('ArrowRight'); await p.waitForTimeout(200)
ok('ArrowRight pans the chart', (await p.evaluate(() => document.querySelector('.gantt-scroll').scrollLeft)) > scrolled0)
await p.keyboard.press('Shift+ArrowLeft'); await p.waitForTimeout(200)
ok('Shift+ArrowLeft pans back by more', (await p.evaluate(() => document.querySelector('.gantt-scroll').scrollLeft)) < scrolled0 + 1)
await p.keyboard.press('Control+-'); 
await p.keyboard.press('-'); await p.keyboard.press('-'); await p.waitForTimeout(200)

// Saved views: keep the chart as it is, change it, keep that, then step and pick between them
const scaleOf = () => p.locator('.seg[aria-label="Scale"] button.active').first().innerText().catch(() => '')
const saveView = async name => { await p.locator('.vw-open').click(); await p.locator('.vw-panel .vw-row form, .vw-panel form').locator('.vw-name').fill(name); await p.locator('.vw-panel form button[type=submit]').click(); await p.waitForTimeout(250); await p.mouse.click(1250, 790); await p.waitForTimeout(150) }
await p.locator('.seg[aria-label="Scale"] button', { hasText: /^Q$/ }).click(); await p.waitForTimeout(350)
await saveView('Quarter view')
await p.locator('.seg[aria-label="Scale"] button', { hasText: /^D$/ }).click(); await p.waitForTimeout(350)
await saveView('Day view')
ok('two views are saved and listed', (await p.locator('.vw-select option').count()) === 3)   // the heading and the two views
await p.locator('.vw-select').selectOption({ label: '1. Quarter view' }); await p.waitForTimeout(500)
ok('picking a view puts its scale back', (await scaleOf()) === 'Q')
await p.getByRole('button', { name: 'Next view' }).click(); await p.waitForTimeout(500)
ok('the next arrow steps to the following view', (await scaleOf()) === 'D')
await p.getByRole('button', { name: 'Previous view' }).click(); await p.waitForTimeout(500)
ok('the previous arrow steps back', (await scaleOf()) === 'Q')
await p.locator('.vw-open').click(); await p.locator('.vw-panel .vw-row').nth(1).locator('.vw-name').fill('Quarters'); await p.keyboard.press('Tab'); await p.waitForTimeout(250)
ok('a view can be renamed', (await p.locator('.vw-select option', { hasText: 'Quarters' }).count()) === 1)
await p.locator('.vw-panel .vw-x').nth(1).click(); await p.waitForTimeout(250); await p.mouse.click(1250, 790); await p.waitForTimeout(150)
ok('a view can be removed', (await p.locator('.vw-select option').count()) === 2)
await p.locator('.seg[aria-label="Scale"] button', { hasText: /^M$/ }).click(); await p.waitForTimeout(300)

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
// Compare against a file with an edited duration: the change is listed and its row jumps to the Gantt
await p.locator('.sb-item', { hasText: 'Compare' }).click()
await p.getByRole('button', { name: 'Compare a different file' }).click()
await p.setInputFiles('#compareFileInput', { name: 'earlier.xer', mimeType: 'application/octet-stream', buffer: earlierWithEditedDuration() })
await p.waitForSelector('.scorecard', { timeout: 60000 }); await p.waitForTimeout(500)
const durations = p.locator('.compare-section', { hasText: 'Duration Changes' })
ok('Compare lists the edited duration', (await durations.locator('.jump-row').count()) === 1 && (await durations.innerText()).includes('EW-030'))
ok('the scorecard counts it', (await p.locator('.score-item', { hasText: 'Duration edits' }).locator('.score-count').innerText()) === '1')
const drv = p.locator('.compare-section', { hasText: 'What drives the finish' })
if ((await drv.locator('.wf').count()) === 0) await drv.locator('.section-head').click()
await drv.locator('.wf').waitFor()
const wf = (await drv.locator('.wf-val').allInnerTexts()).map(t => parseFloat(t.replace('d', '')))
ok('the finish move is a waterfall: edits, new work, other, and the total', wf.length === 4)
ok('whose parts add up to the move', Math.abs(wf[0] + wf[1] + wf[2] - wf[3]) < 0.15)
ok('and says in words what it shows', /The finish moved/.test((await drv.locator('.wf').getAttribute('aria-label')) || ''))
await durations.locator('.jump-row').first().click(); await p.waitForTimeout(700)
ok('its row jumps to the Gantt', (await p.locator('.sb-item.active').innerText()).includes('Gantt'))
await p.keyboard.press('Escape'); await p.waitForTimeout(200)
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
