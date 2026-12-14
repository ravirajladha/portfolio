// Screenshots every scene of a paper presentation, plus the whole post, for visual review.
//
//   node scripts/shoot-paper.mjs <slug> [--base http://localhost:5199] [--light] [--at 0.5,1]
//
// Needs the dev server running (npx vite --port 5199). Writes PNGs to .shots/<slug>/:
//   page.png            the full post with every loop figure frozen on its last frame
//   scene-03-p100.png   scene 3 at p = 1.0 (and one file per value in --at)
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const args = process.argv.slice(2)
const slug = args[0]
if (!slug) { console.error('usage: node scripts/shoot-paper.mjs <slug> [--base url] [--light] [--at 0.5,1]'); process.exit(1) }
const opt = (name, dflt) => { const i = args.indexOf(name); return i > 0 ? args[i + 1] : dflt }
const base = opt('--base', 'http://localhost:5199')
const at = opt('--at', '0.5,1').split(',').map(Number)
const scheme = args.includes('--light') ? 'light' : 'dark'
const out = `.shots/${slug}${scheme === 'light' ? '-light' : ''}`
mkdirSync(out, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, colorScheme: scheme, deviceScaleFactor: 1 })
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => { if (m.type() === 'error' && !m.text().includes('502')) errors.push(m.text()) })

const url = q => `${base}/blog/${slug}${q}`
await page.goto(url('?figp=1'), { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
await page.screenshot({ path: `${out}/page.png`, fullPage: true })

const scenes = await page.locator('.pv-chapters li').count()
for (let k = 0; k < scenes; k++) {
  for (const p of at) {
    await page.goto(url(`?pv=${k}:${p}`), { waitUntil: 'networkidle' })
    await page.locator('.pv-stage svg').waitFor()
    await page.waitForTimeout(250)
    await page.locator('.pv-stage').first().screenshot({ path: `${out}/scene-${String(k + 1).padStart(2, '0')}-p${Math.round(p * 100)}.png` })
  }
}
await browser.close()
console.log(`${scenes} scenes, ${scenes * at.length} scene shots + page.png in ${out}`)
if (errors.length) { console.log('PAGE ERRORS:\n' + [...new Set(errors)].join('\n')); process.exitCode = 2 }
