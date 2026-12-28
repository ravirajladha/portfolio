// Makes the PDF and the 1200 x 630 share image for each digest in public/daily-files/ (not kept in git).
//   npm run digest:files               only what is missing or older than its source
//   npm run digest:files -- --force    everything
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { longDate, renderDigest } from '../src/digest/render.js'

const OUT = 'public/daily-files', DIR = 'src/content/digest', force = process.argv.includes('--force')
mkdirSync(OUT, { recursive: true })
const css = readFileSync('src/digest/digest.css', 'utf8')
const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
const newest = Math.max(...['src/digest/digest.css', 'src/digest/render.js', 'scripts/digest-files.mjs'].map(f => statSync(f).mtimeMs))
const fresh = (file, src) => !force && existsSync(file) && statSync(file).mtimeMs > Math.max(newest, statSync(src).mtimeMs)
const fonts = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=Inter:ital,wght@0,400;0,500;0,600;1,400&family=JetBrains+Mono:wght@400;600&display=swap">'
const vars = '--paper:#fff;--card:#fff;--ink:#141414;--muted:#67635c;--rule:#dcd7ce;--accent:#8a6a32;--serif:Inter,"Segoe UI",Arial,sans-serif;--display:"Bricolage Grotesque",Inter,"Segoe UI",Arial,sans-serif;--mono:"JetBrains Mono",Consolas,monospace'

const paper = d => `<!doctype html><html lang="en" data-theme="light"><head><meta charset="utf-8"><title>${esc(d.title)}</title>${fonts}<style>
:root{${vars}} *{box-sizing:border-box} body{margin:0;background:#fff;color:var(--ink);font-family:var(--serif);-webkit-print-color-adjust:exact;print-color-adjust:exact} a{color:var(--accent);text-underline-offset:2px}
.top{margin-bottom:16pt} .top p{margin:0;color:var(--muted);font-size:10.4pt;line-height:1.5} .top h1{margin:3pt 0 7pt;font:800 27pt/1.06 var(--display);letter-spacing:-.03em;text-wrap:balance} .top .d{color:var(--accent);font-weight:600}
.end{margin-top:16pt;color:var(--muted);font-size:9pt}
${css}</style></head><body><header class="top"><p class="d">Engineering digest, ${longDate(d.date)}</p><h1>${esc(d.title)}</h1><p>${esc(d.summary)}</p></header>
<div class="dg">${renderDigest(d, { open: true }).replaceAll('href="/daily/', 'href="https://attentionisallyouneed.in/daily/')}</div><p class="end">Put together with AI from the linked sources. Numbers are as each source reports them.</p></body></html>`

const card = d => `<!doctype html><html><head><meta charset="utf-8">${fonts}<style>:root{${vars}}*{box-sizing:border-box}
body{margin:0;width:1200px;height:630px;padding:64px 72px;background:radial-gradient(90% 130% at 100% 0%,#17324a 0%,#111d2b 48%,#0a0e14 100%);color:#e9eff7;font-family:var(--serif);display:flex;flex-direction:column;justify-content:space-between}
p{margin:0;font-size:27px;color:#7cc7ff;font-weight:600} h1{margin:0;font:700 74px/1.04 var(--display);letter-spacing:-.035em;text-wrap:balance} .f{display:flex;justify-content:space-between;color:#a9b8ca;font-weight:500}</style></head>
<body><p>${longDate(d.date)}</p><h1>${esc(d.title)}</h1><p class="f"><span>Daily engineering digest</span><span>attentionisallyouneed.in</span></p></body></html>`

const days = readdirSync(DIR).filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort()
const todo = days.filter(f => !fresh(`${OUT}/${f.replace('json', 'pdf')}`, `${DIR}/${f}`) || !fresh(`${OUT}/${f.replace('json', 'jpg')}`, `${DIR}/${f}`))
if (!todo.length) { console.log('digest files: up to date'); process.exit(0) }
const total = todo.length, browser = await chromium.launch()
async function make(f) {
  const d = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8')), page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  try {
    await page.setContent(card(d), { waitUntil: 'load' }); await page.evaluate(() => document.fonts.ready)
    const jpg = await page.screenshot({ type: 'jpeg', quality: 86 })
    await page.setContent(paper(d), { waitUntil: 'load' }); await page.evaluate(() => document.fonts.ready)
    const pdf = await page.pdf({ format: 'A4', printBackground: true, tagged: true, outline: true, displayHeaderFooter: true, margin: { top: '15mm', bottom: '17mm', left: '16mm', right: '16mm' }, headerTemplate: '<span></span>',
      footerTemplate: `<div style="width:100%;padding:0 16mm;font:8px Arial;color:#67635c;display:flex;justify-content:space-between"><span>attentionisallyouneed.in/daily/${d.date}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>` })
    writeFileSync(`${OUT}/${d.date}.jpg`, jpg); writeFileSync(`${OUT}/${d.date}.pdf`, pdf) // only complete files are written
  } finally { await page.close() }
}
await Promise.all([1, 2, 3].map(async () => { // three at a time keeps memory low
  for (let f; (f = todo.shift());) await make(f).catch(e => { console.warn(`${f}: ${e.message.split('\n')[0]}, trying again`); return make(f) })
}))
await browser.close()
console.log(`digest files: made ${total} PDFs and share images`)
