// Checks every lab piece in a real browser, and makes posters.
//   npm run check:lab                    check all pieces
//   npm run check:lab -- <slug>          check one
//   npm run check:lab -- <slug> --poster check it and write public/lab-files/<slug>.jpg
import { existsSync, readdirSync, readFileSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { chromium } from 'playwright'

const args = process.argv.slice(2), poster = args.includes('--poster'), only = args.find(a => !a.startsWith('--'))
const metaDir = 'src/content/lab', fileDir = 'public/lab-files'
const slugs = readdirSync(metaDir).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5))
const htmls = readdirSync(fileDir).filter(f => f.endsWith('.html')).map(f => f.slice(0, -5))
const problems = []
for (const h of htmls) if (!slugs.includes(h)) problems.push(`${h}: has no ${metaDir}/${h}.json`)
if (only && !slugs.includes(only)) problems.push(`${only}: no such piece`)

const list = only ? slugs.filter(s => s === only) : slugs
mkdirSync('.shots', { recursive: true })
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })

async function check(slug) {
  const bad = m => problems.push(`${slug}: ${m}`)
  const file = path.join(fileDir, slug + '.html')
  if (!/^[a-z0-9-]+$/.test(slug)) bad('slug must be lower-case words joined by hyphens')
  if (!existsSync(file)) return bad(`missing ${file}`)
  const meta = JSON.parse(readFileSync(path.join(metaDir, slug + '.json'), 'utf8'))
  for (const k of ['title', 'date', 'tagline', 'try']) if (typeof meta[k] !== 'string' || !meta[k]) bad(`"${k}" is missing`)
  for (const k of ['how', 'tech']) if (!Array.isArray(meta[k]) || !meta[k].length) bad(`"${k}" must be a list`)
  if (!/^\d{4}-\d\d-\d\d$/.test(meta.date)) bad('date must be YYYY-MM-DD')
  const maxKB = meta.maxKB ?? 300 // raise it in the JSON only when the piece carries real data
  if (readFileSync(file).length > maxKB * 1000) bad(`is over ${maxKB} KB`)

  await Promise.all([['desktop', 1200, 750], ['phone', 390, 700]].map(async ([name, width, height]) => {
    const page = await browser.newPage({ viewport: { width, height } })
    page.on('pageerror', e => bad(`${name}: ${e.message}`))
    page.on('console', m => { if (m.type() === 'error') bad(`${name}: console error: ${m.text()}`) })
    page.on('request', r => { if (/^(https?|wss?):/.test(r.url())) bad(`${name}: loads ${r.url()}, pieces must be self-contained`) })
    await page.goto(pathToFileURL(path.resolve(file)).href)
    await page.waitForTimeout(8000) // let opening animations finish
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) bad(`${name}: scrolls sideways`)
    const shot = await page.screenshot({ type: 'jpeg', quality: 82, path: `.shots/lab-${slug}-${name}.jpg` })
    if (shot.length < 12_000) bad(`${name}: looks blank`)
    if (poster && name === 'desktop') await page.screenshot({ type: 'jpeg', quality: 82, path: path.join(fileDir, slug + '.jpg') })
    await page.close()
  }))
  if (!existsSync(path.join(fileDir, slug + '.jpg'))) bad('has no poster, run again with --poster')
}
await Promise.all(list.map(check))
await browser.close()
if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
console.log(`${list.length} piece(s) fine: ${list.join(', ')}. Screenshots are in .shots/`)
