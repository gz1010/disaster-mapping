// Review check (web-odds-links R?): does a copied link carry a searched address or the device location through view=?
import { createRequire } from 'node:module'
const require = createRequire('/home/user/fire-3d/web/package.json')
const { chromium } = require('playwright')

const BASE = 'http://localhost:5229'
const out = process.argv[2] || '/tmp/claude-0/s/664265588536/scratchpad/rv-wol'
// a made-up "home" inside the fixture's area, away from the fire's own framing
const HOME = { lat: 36.15123, lon: -121.38765 }

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl'] })
async function run(kind) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 30 }, permissions: ['geolocation', 'clipboard-read', 'clipboard-write'] })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('pageerror', e.message))
  await page.goto(kind === 'device' ? `${BASE}/?ws=map&preset=command` : `${BASE}/?ws=map&preset=command&incident=fixture-live`, { waitUntil: 'load' })
  await page.waitForTimeout(9000)
  if (kind === 'address') {
    await page.evaluate(async (h) => {
      const ws = await import('/src/state/workspace.ts')
      // exactly what SearchBox.chooseAddress does after a Census match
      ws.useWorkspace.getState().selectLocation({ lat: h.lat, lon: h.lon, source: 'address', label: '123 Example Rd', matchedAddress: '123 EXAMPLE RD', approximate: true, adjustable: true }, { fly: true, zoom: 15 })
    }, HOME)
  } else {
    // the real "Use my location" button, then its "Check this spot" prompt if shown
    const btn = page.locator('.loc-locate-btn').first()
    await btn.click()
    await page.waitForTimeout(1500)
    console.log('device after click:', await page.evaluate(async () => JSON.stringify((await import('/src/state/workspace.ts')).useWorkspace.getState().device)))
  }
  await page.waitForTimeout(5000)
  // copy through the real menu item
  const menu = page.locator('.app-menu-btn, [data-app-menu] button, button[aria-label="More"]').first()
  let url = null
  try {
    await menu.click({ timeout: 10000 })
    await page.locator('[data-menu-item="share"]').click({ timeout: 10000 })
    await page.waitForTimeout(800)
    url = await page.evaluate(() => navigator.clipboard.readText())
  } catch (e) {
    console.log('menu path failed:', e.message.split('\n')[0])
    url = await page.evaluate(async () => (await import('/src/state/runtime.ts')).shareUrl())
  }
  const toast = await page.evaluate(async () => (await import('/src/ui/toast.ts')).useToasts.getState().toasts.map((t) => t.text).join(' | '))
  const sel = await page.evaluate(async () => (await import('/src/state/workspace.ts')).useWorkspace.getState().selection)
  console.log(`\n[${kind}] selection:`, JSON.stringify(sel))
  console.log(`[${kind}] link:`, url)
  console.log(`[${kind}] toast/status:`, toast.slice(0, 400))
  const v = new URL(url).searchParams.get('view')
  if (v) {
    const [lon, lat, zoom] = v.split(',').map(Number)
    const dm = Math.hypot((lon - HOME.lon) * 111320 * Math.cos((HOME.lat * Math.PI) / 180), (lat - HOME.lat) * 110540)
    console.log(`[${kind}] view centre is ${dm.toFixed(1)} m from the private point (zoom ${zoom})`)
  }
  await page.screenshot({ path: `${out}/leak-${kind}.png` })
  await ctx.close()
}
for (const k of process.argv.slice(3).length ? process.argv.slice(3) : ['address', 'device']) await run(k)
await browser.close()
