#!/usr/bin/env node
// Browser check of the web-foundations review fixes (brief 7; docs/redesign/reviews-7/web-foundations.md "Fixes").
// Unit tests run in node without a DOM; this script checks the same rules in Chrome against a running dev server
// (fixture bundles, FIRE3D_LIVE=0):
//   R2  a page whose module cannot be fetched, or that throws while drawing, shows "Could not open this page" in the
//       usual frame and the app stays mounted; "Try again" loads it once the module can be fetched; Esc and the back
//       button close it;
//   R3  a toast shows above an open page (map and Forensic), held at the bottom edge while the page scrolls, inside the
//       dialog; the strip adds no scroll height to a short page;
//   R4  Forensic fire bar on phones (360 and 390 px): the "More" button sits in the second row left of "Hide panels",
//       34 px with the 44 px touch target, nothing overlaps, and the fire's name has room;
//   R5  the "More" menu with the keyboard alone: focus moves in on open, Esc returns it to the button, Tab at the edges
//       goes back to the button or on to the next control and closes the menu;
//   R6  a page opened over a scrolled page starts at its top with its title focused.
//
//   cd web && node ../docs/redesign/shots-7/web-foundations-fix/check-fixes.mjs http://localhost:<vite-port> [--out <dir>]
//
// Prints one line per check and exits 1 when any fails.
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(path.join(process.cwd(), 'package.json'))
const { chromium } = require('playwright')
const args = process.argv.slice(2)
const base = (args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--out') ?? 'http://localhost:5173').replace(/\/$/, '')
const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : null
const GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl']
const b = await chromium.launch({ channel: 'chrome', headless: true, args: GL }).catch(() => chromium.launch({ headless: true, args: GL }))
const results = []
const check = (name, ok, info) => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? ` ${JSON.stringify(info)}` : ''}`) }
const openPage = (p, id) => p.evaluate(async (id) => (await import('/src/state/page.ts')).openPage(id), id)
try {
  // R2: a page whose module cannot be fetched keeps the app and shows the notice in the frame
  {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
    const errors = []
    p.on('pageerror', (e) => errors.push(String(e).slice(0, 120)))
    await p.goto(`${base}/?ws=map&preset=command&incident=fixture-live`, { waitUntil: 'domcontentloaded' })
    await p.waitForSelector('.mw-map canvas', { timeout: 60000 })
    await p.waitForTimeout(4000)
    await p.route('**/src/ui/glossary/GlossaryPage.tsx*', (r) => r.abort())
    await openPage(p, 'glossary')
    await p.waitForFunction(() => document.querySelector('.page-layer h1')?.textContent === 'Could not open this page', null, { timeout: 15000 }).catch(() => {})
    const s = await p.evaluate(() => ({ h1: document.querySelector('.page-layer h1')?.textContent, rootChildren: document.getElementById('root').childElementCount, canvas: !!document.querySelector('.mw-map canvas'), alert: document.querySelector('.page-failed')?.textContent, focus: document.activeElement?.id, search: location.search }))
    check('R2 failed page: notice in the frame, app still mounted', s.h1 === 'Could not open this page' && s.rootChildren > 0 && s.canvas && /could not be opened/.test(s.alert ?? ''), s)
    if (out) await p.screenshot({ path: `${out}/page-failed-desktop.png` })
    // "Try again" once the module can be fetched
    await p.unroute('**/src/ui/glossary/GlossaryPage.tsx*')
    await p.click('.page-retry')
    await p.waitForFunction(() => document.querySelector('.page-layer h1')?.textContent === 'Words explained', null, { timeout: 15000 }).catch(() => {})
    const r = await p.evaluate(() => document.querySelector('.page-layer h1')?.textContent)
    check('R2 "Try again" loads the page once the module can be fetched', r === 'Words explained', { h1: r })
    await p.keyboard.press('Escape')
    await p.waitForFunction(() => !document.querySelector('.page-layer'), null, { timeout: 5000 }).catch(() => {})
    const after = await p.evaluate(() => ({ layer: !!document.querySelector('.page-layer'), canvas: !!document.querySelector('.mw-map canvas'), search: location.search }))
    check('R2 Esc closes it; the map is still there', !after.layer && after.canvas && !after.search.includes('page='), after)
    check('R2 no uncaught page error', errors.length === 0, errors)
    await p.context().close()
  }
  // R2b: a page that throws while drawing
  {
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage()
    await p.route('**/src/ui/scorecard/ScorecardPage.tsx*', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export default function ScorecardPage() { throw new Error("probe: page failed while drawing") }' }))
    await p.goto(`${base}/?ws=map&preset=public&page=scorecard`, { waitUntil: 'domcontentloaded' })
    await p.waitForFunction(() => document.querySelector('.page-layer h1')?.textContent === 'Could not open this page', null, { timeout: 30000 }).catch(() => {})
    const s = await p.evaluate(() => ({ h1: document.querySelector('.page-layer h1')?.textContent, rootChildren: document.getElementById('root').childElementCount, back: document.querySelector('.page-back')?.textContent }))
    check('R2 a page that throws while drawing: notice, app kept (phone)', s.h1 === 'Could not open this page' && s.rootChildren > 0, s)
    if (out) await p.screenshot({ path: `${out}/page-failed-phone.png` })
    await p.click('.page-back')
    await p.waitForFunction(() => !document.querySelector('.page-layer'), null, { timeout: 5000 }).catch(() => {})
    check('R2 the back button closes it', await p.evaluate(() => !document.querySelector('.page-layer')))
    await p.context().close()
  }
  // R3: a toast shows above an open page (map and Forensic)
  for (const ws of ['map', 'forensic']) {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
    await p.goto(`${base}/?ws=${ws}&preset=command&page=glossary`, { waitUntil: 'domcontentloaded' })
    await p.waitForSelector('.page-layer h1', { timeout: 60000 })
    await p.addStyleTag({ content: '.page-body{min-height:3000px}' })
    await p.waitForTimeout(1500)
    await p.evaluate(async () => (await import('/src/ui/toast.ts')).toast('Probe toast', 'ok', 20000))
    // the toast's entry animation has ended (SwiftShader can be slow to draw the map behind)
    await p.waitForFunction(() => { const t = document.querySelector('.page-toasts .toast'); return t && t.getAnimations().every((a) => a.playState === 'finished') }, null, { timeout: 10000 }).catch(() => {})
    const probe = () => p.evaluate(() => {
      const el = document.querySelector('.page-toasts .toast span')
      if (!el) return { found: false }
      const r = el.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return { found: true, visible: el.contains(hit) || hit === el, bottomGap: Math.round(innerHeight - r.bottom), scrollTop: document.querySelector('.page-layer').scrollTop, scrollH: document.querySelector('.page-layer').scrollHeight }
    })
    const top = await probe()
    await p.evaluate(() => { document.querySelector('.page-layer').scrollTop = 1200 })
    await p.waitForTimeout(200)
    const mid = await probe()
    check(`R3 toast visible on a page (${ws}), at the bottom edge while scrolling`, top.visible && mid.visible && Math.abs(top.bottomGap - mid.bottomGap) <= 1, { top, mid })
    if (out && ws === 'map') await p.screenshot({ path: `${out}/page-toast-visible.png` })
    // Tab reaches the toast's close button inside the page
    const tabbable = await p.evaluate(() => [...document.querySelectorAll('.page-layer button')].some((x) => x.closest('.page-toasts')))
    check(`R3 the toast's close button is inside the dialog (${ws})`, tabbable)
    await p.context().close()
  }
  // R3: a short page gets no extra scroll from the toast strip
  {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
    await p.goto(`${base}/?ws=map&preset=command&page=scorecard`, { waitUntil: 'domcontentloaded' })
    await p.waitForSelector('.page-layer h1', { timeout: 60000 })
    await p.waitForTimeout(1000)
    const s = await p.evaluate(() => { const l = document.querySelector('.page-layer'); return { sh: l.scrollHeight, ch: l.clientHeight } })
    check('R3 the toast strip adds no scroll height to a short page', s.sh === s.ch, s)
    await p.context().close()
  }
  // R6: a page opened over a scrolled page starts at its top, with its title in view
  {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
    await p.goto(`${base}/?ws=map&preset=command&page=glossary`, { waitUntil: 'domcontentloaded' })
    await p.waitForSelector('.page-layer h1', { timeout: 60000 })
    await p.addStyleTag({ content: '.page-body{min-height:4000px}' })
    await p.evaluate(() => { document.querySelector('.page-layer').scrollTop = 2000 })
    await p.waitForTimeout(200)
    const before = await p.evaluate(() => document.querySelector('.page-layer').scrollTop)
    await openPage(p, 'scorecard')
    await p.waitForFunction(() => document.querySelector('.page-layer h1')?.textContent === 'Scorecard', null, { timeout: 15000 })
    await p.waitForTimeout(400)
    const after = await p.evaluate(() => { const h = document.getElementById('page-title').getBoundingClientRect(); return { scrollTop: document.querySelector('.page-layer').scrollTop, focus: document.activeElement?.id, titleTop: Math.round(h.top), layers: document.querySelectorAll('.page-layer').length, inert: document.getElementById('root').hasAttribute('inert') } })
    check('R6 page over a page opens at its top, title focused and in view', before === 2000 && after.scrollTop === 0 && after.focus === 'page-title' && after.titleTop >= 0 && after.titleTop < 60 && after.layers === 1 && after.inert, { before, after })
    await p.keyboard.press('Escape')
    await p.waitForFunction(() => !document.querySelector('.page-layer'), null, { timeout: 5000 }).catch(() => {})
    check('R6 Esc closes it and the app is no longer inert', await p.evaluate(() => !document.querySelector('.page-layer') && !document.getElementById('root').hasAttribute('inert')))
    await p.context().close()
  }
  // R4: the Forensic fire bar on phones
  for (const w of [360, 390]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: 2 })).newPage()
    await p.goto(`${base}/?ws=forensic&incident=fixture-demo`, { waitUntil: 'domcontentloaded' })
    await p.waitForSelector('.fx-bar [data-app-menu-trigger]', { timeout: 60000 })
    await p.waitForTimeout(3000)
    const r = await p.evaluate(() => {
      const box = (el) => { const q = el.getBoundingClientRect(); return { l: q.left, r: q.right, t: q.top, b: q.bottom, w: q.width, h: q.height } }
      const bar = document.querySelector('.fx-bar')
      const m = box(bar.querySelector('[data-app-menu-trigger]'))
      const h = box(bar.querySelector('.fx-hide'))
      const v = box(bar.querySelector('.fx-bar-view'))
      const overlap = (a, c) => a.l < c.r && c.l < a.r && a.t < c.b && c.t < a.b
      const before = getComputedStyle(bar.querySelector('[data-app-menu-trigger]'), '::before').inset
      return { more: Math.round(m.w), sameRowAsHide: Math.abs(m.t - h.t) < 1, gap: Math.round(h.l - m.r), overlapView: overlap(m, v), overlapHide: overlap(m, h), name: Math.round(box(bar.querySelector('.picker-name')).w), before, sideways: document.documentElement.scrollWidth > innerWidth }
    })
    check(`R4 Forensic fire bar at ${w} px: More in the second row, 34 px + touch target, no overlap, the name has room`, r.more === 34 && r.sameRowAsHide && r.gap >= 12 && !r.overlapView && !r.overlapHide && r.name >= 30 && r.before === '-6px' && !r.sideways, r)
    if (out) await p.screenshot({ path: `${out}/forensic-fire-phone-${w}.png`, clip: { x: 0, y: 0, width: w, height: 260 } })
    await p.context().close()
  }
  // R5: the More menu with the keyboard alone
  {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
    await p.goto(`${base}/?ws=map&preset=command&incident=fixture-live`, { waitUntil: 'domcontentloaded' })
    await p.waitForSelector('[data-app-menu-trigger]', { timeout: 60000 })
    await p.waitForTimeout(4000)
    const state = () => p.evaluate(() => ({ open: !!document.querySelector('.app-menu-pop'), inMenu: !!document.querySelector('.app-menu-pop')?.contains(document.activeElement), onButton: document.activeElement?.hasAttribute('data-app-menu-trigger') ?? false, cls: document.activeElement?.className?.toString().slice(0, 30), text: (document.activeElement?.textContent ?? '').trim().slice(0, 20) }))
    // empty menu (every slot is still a stub): focus goes to the menu box
    await p.focus('[data-app-menu-trigger]')
    await p.keyboard.press('Enter')
    await p.waitForSelector('.app-menu-pop')
    await p.waitForTimeout(300)
    const empty = await state()
    check('R5 Enter opens the menu and moves focus into it (empty menu: the menu box)', empty.open && empty.inMenu && empty.cls === 'app-menu', empty)
    await p.keyboard.press('Escape')
    await p.waitForTimeout(200)
    const esc = await state()
    check('R5 Esc closes it and focus is back on the More button', !esc.open && esc.onButton, esc)
    // with two items (stand-ins for the filled slots, added as the menu opens)
    await p.evaluate(() => {
      const mo = new MutationObserver(() => {
        const box = document.querySelector('.app-menu-items')
        if (!box || box.childElementCount) return
        for (const t of ['ITEM ONE', 'ITEM TWO']) { const x = document.createElement('button'); x.type = 'button'; x.className = 'app-menu-item'; x.textContent = t; box.append(x) }
      })
      mo.observe(document.body, { childList: true, subtree: true })
    })
    await p.keyboard.press('Enter')
    await p.waitForSelector('.app-menu-pop')
    await p.waitForTimeout(300)
    const first = await state()
    check('R5 with items: focus lands on the first item', first.open && first.inMenu && first.text === 'ITEM ONE', first)
    await p.keyboard.press('Tab')
    const second = await state()
    check('R5 Tab moves to the next item inside the menu', second.open && second.inMenu && second.text === 'ITEM TWO', second)
    await p.keyboard.press('Shift+Tab')
    const back1 = await state()
    await p.keyboard.press('Shift+Tab')
    await p.waitForTimeout(200)
    const out1 = await state()
    check('R5 Shift+Tab before the first item closes the menu and goes back to the button', back1.text === 'ITEM ONE' && back1.open && !out1.open && out1.onButton, { back1, out1 })
    // the control after the button, as Tab from the button would reach it
    await p.keyboard.press('Tab')
    const afterButton = await p.evaluate(() => (document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '').trim().slice(0, 30))
    await p.focus('[data-app-menu-trigger]')
    await p.keyboard.press('Enter')
    await p.waitForSelector('.app-menu-pop')
    await p.waitForTimeout(300)
    await p.keyboard.press('Tab')
    await p.keyboard.press('Tab')
    await p.waitForTimeout(200)
    const out2 = await p.evaluate(() => ({ open: !!document.querySelector('.app-menu-pop'), text: (document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '').trim().slice(0, 30) }))
    check('R5 Tab after the last item closes the menu and goes on to the control after the button', !out2.open && out2.text === afterButton && afterButton !== '', { afterButton, out2 })
    await p.focus('[data-app-menu-trigger]')
    await p.keyboard.press('Enter')
    await p.waitForTimeout(300)
    await p.keyboard.press('Shift+Tab')
    await p.waitForTimeout(100)
    await p.keyboard.press('Enter')
    await p.waitForTimeout(300)
    const reopened = await state()
    await p.focus('[data-app-menu-trigger]')
    const stillOpen = (await state()).open
    await p.keyboard.press('Enter')
    await p.waitForTimeout(200)
    check('R5 the button still toggles the menu (focus moving to it keeps the menu open)', reopened.open && reopened.inMenu && stillOpen && !(await state()).open, reopened)
    if (out) {
      await p.keyboard.press('Enter')
      await p.waitForTimeout(400)
      await p.screenshot({ path: `${out}/appmenu-keyboard-focus.png`, clip: { x: 760, y: 0, width: 520, height: 260 } })
    }
    await p.context().close()
  }
} finally { await b.close() }
console.log(`${results.filter(Boolean).length}/${results.length} passed`)
process.exit(results.every(Boolean) ? 0 : 1)
