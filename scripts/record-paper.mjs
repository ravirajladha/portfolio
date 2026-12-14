// Records a paper presentation to a video file with Playwright's built-in recorder.
//
//   node scripts/record-paper.mjs <slug> [--base http://localhost:5199] [--light]
//
// Opens /blog/<slug>?pvrec=1 (player fills the window, captions on, plays from the start),
// waits for window.__pvDone, and saves public/videos/<slug>.webm (1280x720). Then it adds the
// slug to src/papers/videos.json so the post shows a download link. Recording runs in real
// time, so a 4-minute deck takes about 4 minutes. Run with nothing else heavy on the machine,
// or frames will stutter.
import { chromium } from 'playwright'
import { mkdirSync, renameSync, readFileSync, writeFileSync, rmSync, statSync } from 'node:fs'

const args = process.argv.slice(2)
const slug = args[0]
if (!slug) { console.error('usage: node scripts/record-paper.mjs <slug> [--base url] [--light]'); process.exit(1) }
const i = args.indexOf('--base')
const base = i > 0 ? args[i + 1] : 'http://localhost:5199'
const scheme = args.includes('--light') ? 'light' : 'dark'
const tmp = `.shots/rec-${slug}`
rmSync(tmp, { recursive: true, force: true })
mkdirSync('public/videos', { recursive: true })

const size = { width: 1280, height: 720 }
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: size, colorScheme: scheme, recordVideo: { dir: tmp, size } })
const page = await context.newPage()
await page.goto(`${base}/blog/${slug}?pvrec=1`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => (window).__pvDone === true, null, { timeout: 30 * 60 * 1000, polling: 1000 })
await page.waitForTimeout(1500) // hold the last frame
const video = page.video()
await context.close()
const src = await video.path()
await browser.close()

const out = `public/videos/${slug}.webm`
renameSync(src, out)
rmSync(tmp, { recursive: true, force: true })

const manifest = 'src/papers/videos.json'
const list = JSON.parse(readFileSync(manifest, 'utf8'))
if (!list.includes(slug)) { list.push(slug); list.sort(); writeFileSync(manifest, JSON.stringify(list, null, 2) + '\n') }
console.log(`${out} (${(statSync(out).size / 1e6).toFixed(1)} MB)`)
