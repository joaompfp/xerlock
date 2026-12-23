// Exercise the downloadable synthetic example through the actual parser and UI on either build.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const base = process.argv[2] ?? 'http://localhost:8000/'
const version = process.argv[3]
const shots = process.argv[4]
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, timezoneId: 'America/Los_Angeles' })
  const errors = [], uploads = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.route('**/*', route => {
    const req = route.request()
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method())) {
      const url = new URL(req.url()), body = req.postData() ?? ''
      const sameOrigin = url.origin === new URL(base).origin
      const scheduleData = /RESOURCE-DEMO|TASKRSRC|sample-resources\.xer|Electrical crew/i.test(body)
      // Only the hosted Cloudflare edge adds this beacon. Keep matching any schedule data as a write.
      let rum = false
      if (sameOrigin && url.pathname === '/cdn-cgi/rum' && req.method() === 'POST' && !scheduleData) {
        try {
          const payload = JSON.parse(body)
          rum = typeof payload.eventType === 'number' && typeof payload.siteToken === 'string'
        } catch { /* an unrecognised write fails below */ }
      }
      if ((sameOrigin && !rum) || scheduleData) uploads.push(req.url())
      return route.fulfill({ status: 204 })
    }
    return route.continue()
  })
  const nav = async name => {
    const toggle = page.getByRole('button', { name: 'Navigation', exact: true })
    if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'false') await toggle.click()
    await page.getByRole('navigation').getByRole('button', { name, exact: true }).click({ timeout: 5000 })
  }
  await page.goto(base)
  await page.locator('.sample-link').click()
  await page.getByRole('heading', { name: 'Review', exact: true }).waitFor({ timeout: 90000 })
  if (version) assert.equal(await page.getByRole('link', { name: /^v\d+\.\d+\.\d+$/ }).innerText(), `v${version}`)
  await nav('Resources')
  await page.getByText('No resource assignments were exported', { exact: false }).waitFor()
  const demo = page.waitForResponse(r => r.url() === new URL('sample-resources.xer', base).href)
  await page.getByRole('button', { name: 'Open the resource example' }).click()
  assert.equal((await demo).status(), 200)
  const main = page.getByRole('region', { name: 'Resource loading' })
  await main.getByRole('img', { name: 'Stacked remaining load' }).waitFor({ timeout: 90000 })
  const peak = main.locator('.resource-peak')
  assert.match(await peak.innerText(), /Apr 2026.*90 h/s)
  assert.match(await main.getByRole('table', { name: /^Remaining load by resource for / }).innerText(), /ELEC.*70 h/s)
  const inventory = main.getByRole('table', { name: 'Resource catalogue' })
  assert.equal(await inventory.locator('tbody tr').count(), 5)
  assert.match(await inventory.getByRole('row', { name: /Supplier equipment/ }).innerText(), /Assigned, no load/)
  assert.match(await inventory.getByRole('row', { name: /Back-up crew/ }).innerText(), /Unassigned/)
  assert.match(await inventory.getByRole('row', { name: /Pipe stock/ }).innerText(), /500/)
  assert.match(await main.locator('.resource-curve-values').innerText(), /Planned.*134 h.*Actual.*14 h/s)
  const people = main.getByRole('button', { name: 'People', exact: true })
  const hours = main.getByRole('button', { name: 'Hours', exact: true })
  const capacityReadout = main.getByRole('region', { name: 'Daily capacity for inspected period' })
  await people.press('Enter')
  assert.match(await peak.innerText(), /Apr 2026.*0\.49 people/s)
  assert.match(await main.getByText(/^Peak day /).innerText(), /2\.58 people/)
  assert.match(await main.locator('.resource-curve-values').innerText(), /16\.75 person-days.*1\.75 person-days/s)
  const selector = main.getByRole('combobox', { name: 'Resource', exact: true })
  assert.deepEqual(await selector.getByRole('option').allTextContents(), ['All labour resources', 'CIVIL: Civil crew', 'ELEC: Electrical crew', 'SPARE: Back-up crew'])
  assert.match(await capacityReadout.innerText(), /03-Apr-26.*14 h above capacity/s)
  assert.match(await capacityReadout.innerText(), /working hours on the resource's own calendar and the Max Units\/Time rate in force/)
  assert.match(await capacityReadout.innerText(), /ELEC is scheduled on 03-Apr-26, a day its resource calendar has no working hours\. Reschedule the work to a working day, or adjust that calendar\./)
  assert.match(await capacityReadout.innerText(), /Capacity unknown on one or more days: CIVIL/)
  assert.ok(await main.locator('svg .load-breach').count() > 0)
  const shift = main.getByRole('spinbutton', { name: 'Hours per person per day', exact: true })
  assert.equal(await shift.inputValue(), '8')
  const defaultCapacity = await capacityReadout.innerText()
  await shift.fill('10')
  await shift.press('Tab')
  assert.match(await peak.innerText(), /0\.39 people/)
  assert.match(await main.getByText(/^Peak day /).innerText(), /2\.07 people/)
  assert.match(await main.locator('.resource-curve-values').innerText(), /13\.4 person-days.*1\.4 person-days/s)
  assert.equal(await capacityReadout.innerText(), defaultCapacity, 'changing display hours leaves the capacity report unchanged')
  if (shots) await page.screenshot({ path: `${shots}/resources-desktop.png` })
  await main.getByText('Configure capacity', { exact: true }).click()
  await main.getByRole('combobox', { name: 'Capacity resource', exact: true }).selectOption({ label: 'ELEC: Electrical crew' })
  const max = main.getByRole('spinbutton', { name: 'Manual Max Units / Time', exact: true })
  await max.fill('1')
  await max.press('Tab')
  assert.match(await capacityReadout.innerText(), /5 days over capacity/)
  await max.fill('')
  await max.press('Tab')
  assert.equal(await capacityReadout.innerText(), defaultCapacity, 'clearing a manual limit restores the XER limit')
  await main.getByText('Configure capacity', { exact: true }).click()
  await hours.click()
  assert.match(await main.locator('.resource-curve-values').innerText(), /Planned.*134 h.*Actual.*14 h/s)
  await main.getByRole('button', { name: 'Weekly', exact: true }).press('Enter')
  assert.match(await peak.innerText(), /30-Mar-26.*69\.33 h/s)
  const inspect = main.getByRole('combobox', { name: 'Inspect period', exact: true })
  await inspect.selectOption({ label: '06-Apr-26 to 12-Apr-26' })
  assert.match(await main.getByRole('table', { name: /^Remaining load by resource for / }).innerText(), /ELEC.*14 h/s)
  await main.getByRole('combobox', { name: 'Resource', exact: true }).selectOption({ label: 'PIPE: Pipe stock' })
  assert.match(await peak.innerText(), /500 m/)
  assert.doesNotMatch(await main.getByRole('table', { name: /^Remaining load by resource for / }).innerText(), /ELEC/)
  await main.getByRole('combobox', { name: 'Resource', exact: true }).selectOption({ label: 'OTHER: Supplier equipment' })
  await main.getByText('No remaining load in this selection.', { exact: true }).waitFor()
  await main.getByRole('combobox', { name: 'Resource', exact: true }).selectOption({ label: 'All hourly resources' })
  await main.getByRole('button', { name: 'Monthly', exact: true }).click()
  await people.click()

  const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
  await page.addScriptTag({ content: axe })
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    await page.evaluate(() => document.fonts.ready)
    const layout = await main.evaluate(region => {
      const chart = region.querySelector('svg[aria-label="Stacked remaining load"]')
      const bar = chart?.querySelector('rect.load-bar')?.getBoundingClientRect()
      return { overflow: document.documentElement.scrollWidth > innerWidth, visibleBar: bar?.width > 0 && bar?.height > 0 && bar.bottom > 0 && bar.top < innerHeight }
    })
    assert.deepEqual(layout, { overflow: false, visibleBar: true }, `populated resource view at ${width}px`)
  }
  await page.getByRole('button', { name: 'Dark', exact: true }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  // When the desktop sidebar becomes a hidden drawer, wait for that transition to finish.
  await page.waitForFunction(() => document.querySelector('#app-sidebar').getBoundingClientRect().right <= 1)
  const faults = await main.evaluate(async el => (await window.axe.run(el, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => ({
    id: v.id, nodes: v.nodes.map(n => [n.target, n.failureSummary]),
  })))
  assert.deepEqual(faults, [], 'axe on populated Resources in dark theme at phone width')
  if (shots) await page.screenshot({ path: `${shots}/resources-mobile.png` })

  await page.setViewportSize({ width: 1440, height: 900 })
  await nav('Activity table')
  const dock = page.getByRole('region', { name: 'Activity details' })
  await page.locator('.act-row', { hasText: 'A100' }).first().click()
  await dock.getByRole('tab', { name: 'Resources' }).click()
  const assignments = dock.getByRole('table', { name: 'Resource assignments' })
  assert.match(await assignments.innerText(), /Electrical crew.*84.*14.*70/s)
  await page.locator('.act-row', { hasText: 'A400' }).first().click()
  await dock.getByRole('tab', { name: 'Resources' }).click()
  assert.match(await assignments.innerText(), /Supplier equipment.*Assigned, no load/s)
  await page.locator('.act-row', { hasText: 'A500' }).first().click()
  assert.equal(await dock.getByRole('tab', { name: 'Resources' }).count(), 0)

  assert.deepEqual(errors, [], 'browser errors')
  assert.deepEqual(uploads, [], 'no upload or same-origin write')
  console.log(`Resources: empty state, demo, plots, periods, people, capacity, responsive layout, axe and assignment dock passed at ${base}`)
} finally {
  await browser.close()
}
