#!/usr/bin/env node
// Browser check of the full-page mechanism ?page= (brief 7, PLAN-7 §5.2 and §7.2 M2; web-foundations). Unit tests run
// in node without a DOM (web/src/state/page.test.ts, web/src/ui/page/*.test.ts); this script checks the same rules in
// Chrome against a running dev server:
//   1. the page renders through a portal on document.body (never inside #root), and #root is inert + aria-hidden;
//   2. focus lands on the page's h1; Tab and Shift+Tab stay inside the page;
//   3. a tooltip ([data-tip]) shows on the page; the app's shortcuts (H) do nothing under it;
//   4. Esc closes the page, returns focus to the opener and Back-steps to the view (address without ?page=);
//   5. the map is not remounted (the same canvas and map elements: a probe attribute set before survives), and the open
//      event and the time are kept;
//   6. the browser's Back closes a page; a reload with ?page= opens it and its back button closes it in place, with
//      focus on the "More" menu button (no opener to return to);
//   7. Forensic says "Back to 3D"; a phone says "Back" (44 px button) with no sideways scroll.
//
//   cd web && node ../docs/redesign/shots-7/web-foundations/check-page.mjs http://localhost:<vite-port> [--backend swiftshader]
//
// Prints one line per check and exits 1 when any fails.
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(path.join(process.cwd(), 'package.json'))
const { chromium } = require('playwright')

const args = process.argv.slice(2)
const base = (args.find((a) => !a.startsWith('--')) ?? 'http://localhost:5173').replace(/\/$/, '')
const backend = args.includes('--backend') ? args[args.indexOf('--backend') + 1] : 'swiftshader'
const GL = backend === 'gpu' ? ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl']

const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: GL }).catch(() => chromium.launch({ headless: true, args: GL }))
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))

  // --- open from the map view ---------------------------------------------------------------------------------
  await page.goto(`${base}/?ws=map&preset=command&incident=fixture-live`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.mw-map canvas', { timeout: 30000 })
  await page.waitForTimeout(6000)
  const before = await page.evaluate(async () => {
    const store = (await import('/src/state/store.ts')).useStore
    const canvas = document.querySelector('.mw-map canvas')
    canvas.dataset.probe = 'kept'
    document.querySelector('#mw-map').dataset.probe = 'kept'
    const s = store.getState()
    // the opener: the first button of the top bar
    const opener = document.querySelector('.mw-header button')
    opener.dataset.opener = '1'
    opener.focus()
    return { search: location.search, len: history.length, time: s.timeMs, collapsed: s.panelsCollapsed, incident: s.incidentId }
  })
  await page.evaluate(async () => (await import('/src/state/page.ts')).openPage('glossary'))
  await page.waitForFunction(() => document.querySelector('.page-layer h1')?.textContent === 'Words explained', null, { timeout: 15000 })
  await page.waitForTimeout(300)
  const open = await page.evaluate(() => {
    const layer = document.querySelector('.page-layer')
    const root = document.getElementById('root')
    return {
      parentIsBody: layer.parentElement === document.body,
      insideRoot: root.contains(layer),
      inert: root.hasAttribute('inert'),
      hidden: root.getAttribute('aria-hidden'),
      dialog: layer.getAttribute('role') === 'dialog' && layer.getAttribute('aria-modal') === 'true',
      label: document.getElementById(layer.getAttribute('aria-labelledby'))?.textContent,
      focus: document.activeElement?.id,
      search: location.search,
      len: history.length,
    }
  })
  check('portal on document.body, outside #root', open.parentIsBody && !open.insideRoot)
  check('#root inert and aria-hidden while the page is open', open.inert && open.hidden === 'true')
  check('modal dialog named by its h1', open.dialog && open.label === 'Words explained')
  check('focus lands on the h1', open.focus === 'page-title', `active #${open.focus}`)
  check('opening pushed one entry with ?page=glossary', open.len === before.len + 1 && /[?&]page=glossary/.test(open.search), open.search)

  // the stub page has one control (the back button): add two more to the page body so the wrap is a real test
  await page.evaluate(() => {
    const body = document.querySelector('.page-body')
    for (const t of ['first extra', 'second extra']) {
      const b = document.createElement('button')
      b.textContent = t
      b.className = 'probe-btn'
      body.append(b)
    }
  })
  const inside = async () => page.evaluate(() => document.querySelector('.page-layer').contains(document.activeElement) && document.activeElement !== document.querySelector('.page-layer'))
  let trapped = true
  const seen = new Set()
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab')
    trapped &&= await inside()
    seen.add(await page.evaluate(() => document.activeElement?.textContent?.trim() || document.activeElement?.tagName))
  }
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Shift+Tab')
    trapped &&= await inside()
  }
  check('Tab and Shift+Tab stay inside the page', trapped, [...seen].join(', '))

  await page.hover('.page-back')
  await page.waitForTimeout(700)
  const tip = await page.evaluate(() => document.querySelector('[role="tooltip"]')?.textContent ?? null)
  check('a tooltip shows on the page', tip != null && /Close this page/.test(tip), tip ?? 'none')
  await page.mouse.move(640, 600)

  await page.evaluate(() => document.querySelector('.page-title').focus())
  await page.keyboard.press('h')
  const collapsed = await page.evaluate(async () => (await import('/src/state/store.ts')).useStore.getState().panelsCollapsed)
  check('app shortcuts do nothing under the page (H)', collapsed === before.collapsed)

  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.page-layer'), null, { timeout: 5000 })
  await page.waitForTimeout(400)
  const closed = await page.evaluate(async () => {
    const s = (await import('/src/state/store.ts')).useStore.getState()
    const root = document.getElementById('root')
    return {
      opener: document.activeElement?.dataset?.opener === '1',
      inert: root.hasAttribute('inert') || root.hasAttribute('aria-hidden'),
      search: location.search,
      canvasKept: document.querySelector('.mw-map canvas')?.dataset.probe === 'kept',
      mainKept: document.querySelector('#mw-map')?.dataset.probe === 'kept',
      time: s.timeMs,
      incident: s.incidentId,
    }
  })
  check('Esc closes the page and returns focus to the opener', closed.opener)
  check('#root interactive again', !closed.inert)
  check('Esc went Back: the address is the view again', !/[?&]page=/.test(closed.search), closed.search)
  check('map not remounted (same canvas and map element)', closed.canvasKept && closed.mainKept)
  check('event and time kept', closed.incident === before.incident && closed.time === before.time, `${closed.incident} ${closed.time}`)

  // --- the browser's Back closes a page -------------------------------------------------------------------------
  await page.evaluate(async () => (await import('/src/state/page.ts')).openPage('scorecard', { model: 'gfs025' }))
  await page.waitForSelector('.page-layer h1')
  await page.goBack()
  await page.waitForFunction(() => !document.querySelector('.page-layer'), null, { timeout: 5000 })
  const afterBack = await page.evaluate(async () => ({
    search: location.search,
    canvasKept: document.querySelector('.mw-map canvas')?.dataset.probe === 'kept',
    incident: (await import('/src/state/store.ts')).useStore.getState().incidentId,
  }))
  check("the browser's Back closes the page and keeps the map", afterBack.canvasKept && afterBack.incident === before.incident && !/page=/.test(afterBack.search), afterBack.search)

  // --- a reload with ?page= --------------------------------------------------------------------------------------
  await page.goto(`${base}/?ws=map&incident=fixture-live&page=glossary&term=ensemble`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.page-layer h1', { timeout: 30000 })
  await page.waitForTimeout(500)
  const reload = await page.evaluate(() => ({ focus: document.activeElement?.id, len: history.length, title: document.querySelector('.page-layer h1').textContent }))
  check('a link / reload with ?page= opens the page, h1 focused', reload.title === 'Words explained' && reload.focus === 'page-title')
  await page.click('.page-back')
  await page.waitForFunction(() => !document.querySelector('.page-layer'), null, { timeout: 5000 })
  await page.waitForTimeout(300)
  const linked = await page.evaluate(() => ({ search: location.search, len: history.length, more: document.activeElement?.hasAttribute('data-app-menu-trigger') }))
  check('its back button closes it in place (no Back out of the app)', linked.len === reload.len && !/page=|term=/.test(linked.search), linked.search)
  check('with no opener (a link), focus goes to the "More" menu button', linked.more === true)

  // --- an unknown page is ignored ------------------------------------------------------------------------------------
  await page.goto(`${base}/?ws=map&page=settings`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(3000)
  check('an unknown ?page= is ignored', (await page.$('.page-layer')) == null)

  // --- Forensic -----------------------------------------------------------------------------------------------------
  await page.goto(`${base}/?ws=forensic&incident=fixture-live&page=scorecard`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.page-layer h1', { timeout: 30000 })
  const fx = await page.evaluate(() => document.querySelector('.page-back')?.textContent)
  check('Forensic: "Back to 3D"', fx === 'Back to 3D', fx)

  // --- phone ----------------------------------------------------------------------------------------------------------
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const pp = await phone.newPage()
  await pp.goto(`${base}/?ws=map&preset=public&page=glossary`, { waitUntil: 'domcontentloaded' })
  await pp.waitForSelector('.page-layer h1', { timeout: 30000 })
  await pp.waitForTimeout(500)
  const ph = await pp.evaluate(() => {
    const b = document.querySelector('.page-back')
    const layer = document.querySelector('.page-layer')
    return { text: b.textContent, name: b.getAttribute('aria-label'), h: b.getBoundingClientRect().height, sideways: layer.scrollWidth > layer.clientWidth || document.documentElement.scrollWidth > innerWidth, hdr: document.querySelector('.page-hdr').getBoundingClientRect().height }
  })
  check('phone: "Back" (named "Back to the map"), 44 px button, 52 px header', ph.text === 'Back' && ph.name === 'Back to the map' && ph.h >= 44 && Math.round(ph.hdr) === 52, `${ph.text} ${ph.h}px ${ph.hdr}px`)
  check('phone: no sideways scroll', !ph.sideways)
  await phone.close()

  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' | '))
  await ctx.close()
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
