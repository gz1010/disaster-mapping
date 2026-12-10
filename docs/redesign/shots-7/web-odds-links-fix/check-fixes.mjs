// Fix checks for web-odds-links (review R1-R8) in the real app on fixture data. Needs the API on 8747 and the web
// server on 5227 (FIRE3D_LIVE=0). Usage: node check-fixes.mjs <out-dir> [scenario ...]
//   address         Command: a searched address (camera flown to it), then "Copy link to this view"
//   address-closed  the same, then the card's clear button (no point selected), then copy
//   device          the overview: the real "Use my location" button, then copy
//   forensic-layers a Forensic link with lyr=-3d.detections,3d.wind; then a copy from Forensic
//   testing-tag     Command readout of a run whose forecast.json says ecmwf_aifs025 (rewritten in the browser only)
//   hover           Forensic: the burn probability under 20,000 random points (real lib/geo + hoverBurn), and a hover
//   banner-past     the banner texts seen while a link to a past event loads
//   public-flood    buildExactViewUrl in Public with a flood handle: no fstep
import { createRequire } from 'node:module'
const require = createRequire('/home/user/fire-3d/web/package.json')
const { chromium } = require('playwright')

const BASE = 'http://localhost:5227'
const out = process.argv[2] || '.'
// a made-up "home" inside the fixture's area (the same as the review's)
const HOME = { lat: 36.15123, lon: -121.38765 }
const leaks = (url) => url.includes('36.151') || url.includes('121.387')

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl'] })

async function newPage(extra = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 30 },
    permissions: ['geolocation', 'clipboard-read', 'clipboard-write'],
    ...extra,
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('pageerror', e.message))
  return { ctx, page }
}

async function copyLink(page) {
  await page.locator('.app-menu-btn').first().click({ timeout: 10000 })
  await page.locator('[data-menu-item="share"]').click({ timeout: 10000 })
  await page.waitForTimeout(800)
  const url = await page.evaluate(() => navigator.clipboard.readText())
  const toast = await page.evaluate(async () => (await import('/src/ui/toast.ts')).useToasts.getState().toasts.at(-1)?.text ?? '')
  return { url, toast }
}

function report(kind, { url, toast }) {
  const q = new URL(url).searchParams
  console.log(`[${kind}] link: ${url}`)
  console.log(`[${kind}] view=: ${q.get('view')}  sel=: ${q.get('sel')}  private point in link: ${leaks(url)}`)
  console.log(`[${kind}] toast: ${toast}`)
}

const scenarios = {
  async address() {
    const { ctx, page } = await newPage()
    await page.goto(`${BASE}/?ws=map&preset=command&incident=fixture-live`, { waitUntil: 'load' })
    await page.waitForTimeout(9000)
    await page.evaluate(async (h) => {
      const ws = await import('/src/state/workspace.ts')
      // exactly what SearchBox.chooseAddress does after a Census match
      ws.useWorkspace.getState().selectLocation({ lat: h.lat, lon: h.lon, source: 'address', label: '123 Example Rd', matchedAddress: '123 EXAMPLE RD', approximate: true, adjustable: true }, { fly: true, zoom: 15 })
    }, HOME)
    await page.waitForTimeout(5000)
    const r = await copyLink(page)
    report('address', r)
    await page.screenshot({ path: `${out}/r1-address-no-view.png` })
    await ctx.close()
  },

  async 'address-closed'() {
    const { ctx, page } = await newPage()
    await page.goto(`${BASE}/?ws=map&preset=command&incident=fixture-live`, { waitUntil: 'load' })
    await page.waitForTimeout(9000)
    await page.evaluate(async (h) => {
      const ws = await import('/src/state/workspace.ts')
      ws.useWorkspace.getState().selectLocation({ lat: h.lat, lon: h.lon, source: 'address', label: '123 Example Rd', matchedAddress: '123 EXAMPLE RD', approximate: true, adjustable: true }, { fly: true, zoom: 15 })
    }, HOME)
    await page.waitForTimeout(4000)
    // the card's own clear button
    await page.locator('button[aria-label^="Clear"]').first().click({ timeout: 10000 })
    await page.waitForTimeout(800)
    console.log('[address-closed] selection after clear:', await page.evaluate(async () => JSON.stringify((await import('/src/state/workspace.ts')).useWorkspace.getState().selection)))
    const r = await copyLink(page)
    report('address-closed', r)
    await page.screenshot({ path: `${out}/r1-address-closed-no-view.png` })
    // back to the fire's own framing: is the camera still near the address?
    await page.evaluate(async () => (await import('/src/state/workspace.ts')).useWorkspace.getState().returnToIncident())
    await page.waitForTimeout(4000)
    const cam = await page.evaluate(async () => JSON.stringify((await import('/src/map/mapStore.ts')).useMapRuntime.getState().camera))
    console.log('[address-closed] camera after "back to the fire":', cam)
    report('address-closed, back to the fire', await copyLink(page))
    await ctx.close()
  },

  async device() {
    const { ctx, page } = await newPage()
    await page.goto(`${BASE}/?ws=map&preset=command`, { waitUntil: 'load' })
    await page.waitForTimeout(9000)
    await page.locator('.loc-locate-btn').first().click()
    await page.waitForTimeout(5000)
    console.log('[device] device set:', await page.evaluate(async () => (await import('/src/state/workspace.ts')).useWorkspace.getState().device != null))
    const r = await copyLink(page)
    report('device', r)
    await page.screenshot({ path: `${out}/r1-device-no-view.png` })
    await ctx.close()
  },

  async 'forensic-layers'() {
    const { ctx, page } = await newPage()
    const shared = Date.now() - 60_000
    await page.goto(`${BASE}/?ws=forensic&incident=fixture-live&lyr=-3d.detections,3d.wind&shared=${shared}`, { waitUntil: 'load' })
    await page.waitForTimeout(12000)
    const L = await page.evaluate(async () => {
      const s = (await import('/src/state/store.ts')).useStore.getState().layers
      return { detections: s.detections.visible, wind: s.wind.visible, trees: s.trees.visible }
    })
    console.log('[forensic-layers] Forensic layers after the link:', JSON.stringify(L))
    console.log('[forensic-layers] address bar:', await page.evaluate(() => location.search))
    await page.screenshot({ path: `${out}/r4-forensic-link-layers.png` })
    // a copy from Forensic carries them back
    await page.evaluate(async () => (await import('/src/state/store.ts')).useStore.getState().setLayerVisible('trees', false))
    const url = await page.evaluate(async () => (await import('/src/state/runtime.ts')).shareUrl())
    console.log('[forensic-layers] copied lyr=:', new URL(url).searchParams.get('lyr'))
    await ctx.close()
  },

  async 'testing-tag'() {
    const { ctx, page } = await newPage()
    // the fixture has no AI run: rewrite fx-001's forecast.json in this browser only, as if it were made with AIFS
    await page.route('**/bundles/fixture-live/forecasts/fx-001/forecast.json*', async (route) => {
      const res = await route.fetch()
      const j = await res.json()
      j.weather = { ...j.weather, ensemble: 'ecmwf_aifs025' }
      await route.fulfill({ response: res, json: j })
    })
    const shared = Date.now() - 60_000
    // a shared link that selects the run and a point inside the fire's spread
    await page.goto(`${BASE}/?ws=map&preset=command&incident=fixture-live&run=fx-001&sel=36.18041,-121.49365&shared=${shared}`, { waitUntil: 'load' })
    await page.waitForTimeout(14000)
    const model = await page.locator('.cro-model').first().innerText().catch(() => '(no model line)')
    console.log('[testing-tag] model line:', model.replace(/\s+/g, ' '))
    console.log('[testing-tag] "More" open:', await page.locator('details.cro-more').first().evaluate((d) => d.open).catch(() => null))
    await page.screenshot({ path: `${out}/r3-testing-tag-on-model-line.png`, clip: { x: 0, y: 60, width: 560, height: 700 } })
    await ctx.close()
  },

  async 'testing-tag-phone'() {
    const { ctx, page } = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: 'reduce' })
    await page.route('**/bundles/fixture-live/forecasts/fx-001/forecast.json*', async (route) => {
      const res = await route.fetch()
      const j = await res.json()
      j.weather = { ...j.weather, ensemble: 'ecmwf_aifs025' }
      await route.fulfill({ response: res, json: j })
    })
    const shared = Date.now() - 60_000
    await page.goto(`${BASE}/?ws=map&preset=command&incident=fixture-live&run=fx-001&shared=${shared}`, { waitUntil: 'load' })
    await page.waitForTimeout(12000)
    // a newly picked point opens the phone sheet
    await page.evaluate(async () => (await import('/src/state/workspace.ts')).useWorkspace.getState().selectLocation({ lat: 36.18041, lon: -121.49365, source: 'click' }, { fly: false }))
    await page.waitForTimeout(3000)
    const model = page.locator('.cro-model').first()
    await model.scrollIntoViewIfNeeded().catch(() => undefined)
    console.log('[testing-tag-phone] model line:', (await model.innerText().catch(() => '(none)')).replace(/\s+/g, ' '))
    await page.screenshot({ path: `${out}/r3-testing-tag-phone.png` })
    await ctx.close()
  },

  async hover() {
    const { ctx, page } = await newPage()
    await page.goto(`${BASE}/?ws=forensic&incident=fixture-live`, { waitUntil: 'load' })
    await page.waitForTimeout(14000)
    // the real sampling code and hoverBurn over the real raster (as the review did, with the app's own modules)
    const r = await page.evaluate(async () => {
      const geo = await import('/src/lib/geo.ts')
      const { hoverBurn } = await import('/src/ui/odds/odds.ts')
      const st = (await import('/src/state/store.ts')).useStore.getState()
      const m = st.manifest
      const f = st.forecast
      const file = m.forecasts.find((x) => x.run_id === f.run_id).file.replace('forecast.json', 'burn_probability.bin')
      const buf = await (await fetch(`/api/bundles/${m.id}/${file}`)).arrayBuffer()
      const data = new Float32Array(buf)
      const w = Math.round(Math.sqrt(data.length))
      const ext = m.grid.extent_m
      let worstOld = 0
      let mismatchNew = 0
      let seed = 7
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
      for (let i = 0; i < 20000; i++) {
        const x = (rnd() - 0.5) * ext
        const z = (rnd() - 0.5) * ext
        const near = geo.sampleNearest(data, w, w, x, z, ext)
        const smooth = geo.sampleBilinear(data, w, w, x, z, ext)
        const b = hoverBurn(near, smooth, f.weather.members)
        if (b.burnedRuns == null) continue
        worstOld = Math.max(worstOld, Math.abs(Math.round(smooth * 100) - Math.round((b.burnedRuns / f.weather.members) * 100)))
        if (Math.round(b.pBurn * 100) !== Math.round((b.burnedRuns / f.weather.members) * 100)) mismatchNew++
      }
      const x = -373.7
      const z = -3062.6
      const worst = hoverBurn(geo.sampleNearest(data, w, w, x, z, ext), geo.sampleBilinear(data, w, w, x, z, ext), f.weather.members)
      return { worstOld, mismatchNew, worst, smoothAtWorst: geo.sampleBilinear(data, w, w, x, z, ext) }
    })
    console.log('[hover] 20,000 points: largest gap before the fix (points):', r.worstOld, ' boxes that disagree after the fix:', r.mismatchNew)
    console.log(`[hover] the review's worst point: smooth ${Math.round(r.smoothAtWorst * 100)}% -> now P(BURN) ${Math.round(r.worst.pBurn * 100)}% beside ${r.worst.burnedRuns} of 31 runs`)
    // a real hover over the 3D view
    const canvas = page.locator('canvas').first()
    const box = await canvas.boundingBox()
    for (const [fx, fy] of [[0.5, 0.5], [0.45, 0.55], [0.55, 0.45]]) {
      await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy, { steps: 4 })
      await page.waitForTimeout(1500)
      const t = await page.locator('.sc-probe').first().innerText().catch(() => '')
      if (/P\(BURN\)/.test(t)) {
        console.log('[hover] box:', t.replace(/\s+/g, ' '))
        break
      }
    }
    await page.screenshot({ path: `${out}/r2-forensic-hover.png` })
    await ctx.close()
  },

  async 'banner-past'() {
    const { ctx, page } = await newPage()
    const seen = []
    await page.exposeFunction('seenBanner', (t) => {
      if (seen.at(-1) !== t) seen.push(t)
    })
    await page.addInitScript(() => {
      setInterval(() => {
        const el = document.querySelector('.share-banner-line')
        window.seenBanner?.(el ? el.textContent : '(no banner)')
      }, 50)
    })
    const t = Date.UTC(2025, 6, 2, 18, 0)
    await page.goto(`${BASE}/?ws=map&preset=command&incident=fixture-demo&t=${t}&shared=${t + 86_400_000}`, { waitUntil: 'load' })
    await page.waitForTimeout(10000)
    console.log('[banner-past] banner texts in order:', JSON.stringify(seen))
    await page.screenshot({ path: `${out}/r7-banner-past.png`, clip: { x: 360, y: 0, width: 720, height: 220 } })
    await ctx.close()
  },

  async 'public-flood'() {
    const { ctx, page } = await newPage()
    await page.goto(`${BASE}/?ws=map&hazard=floods&flood=fixture-flood`, { waitUntil: 'load' })
    await page.waitForTimeout(8000)
    const r = await page.evaluate(async () => {
      const { buildExactViewUrl } = await import('/src/share/exactView.ts')
      const { shareStateNow } = await import('/src/share/sharedView.ts')
      const s = shareStateNow()
      const cursor = Date.UTC(2026, 10, 20, 12)
      return {
        public: new URL(buildExactViewUrl({ ...s, preset: 'public', floodCursorMs: cursor })).searchParams.get('fstep'),
        command: new URL(buildExactViewUrl({ ...s, preset: 'command', floodCursorMs: cursor })).searchParams.get('fstep'),
        event: JSON.stringify(s.event),
      }
    })
    console.log(`[public-flood] event ${r.event}: fstep in Public = ${r.public}, in Command = ${r.command}`)
    await ctx.close()
  },
}

const pick = process.argv.slice(3)
for (const k of pick.length ? pick : Object.keys(scenarios)) {
  try {
    await scenarios[k]()
  } catch (e) {
    console.log(`[${k}] failed:`, e.message.split('\n')[0])
  }
}
await browser.close()
