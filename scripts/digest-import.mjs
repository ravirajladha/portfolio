// Reads daily digests (.json from the scheduled task, or its .html files) and writes src/content/digest/<date>.json.
//   node scripts/digest-import.mjs <file or folder>...      add --force to replace days that are already imported
// The files come from an automatic task that reads the web, so nothing from them is trusted: text is stored
// as plain text, and diagrams are rebuilt from an allow-list of SVG elements and attributes.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { chromium } from 'playwright'

const OUT = 'src/content/digest'
const args = process.argv.slice(2), force = args.includes('--force')
const files = args.filter(a => !a.startsWith('--')).flatMap(a => statSync(a).isDirectory() ? readdirSync(a).map(f => join(a, f)) : [a])
const days = new Map()
for (const f of files.sort()) {
  const m = basename(f).match(/^digest-(\d{4}-\d\d-\d\d).*\.(json|html)$/)
  if (m && !(days.get(m[1])?.endsWith('.json') && m[2] === 'html')) days.set(m[1], f) // JSON wins over HTML
}
if (!days.size) { console.error('No digest-YYYY-MM-DD.json or .html files found.'); process.exit(1) }

// ---------- runs inside the page ----------
function legacy(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), svgs = []
  const embedded = doc.querySelector('script#digest-data')
  if (embedded) return { digest: JSON.parse(embedded.textContent) }
  doc.querySelectorAll('svg').forEach(s => { const t = doc.createElement('p'); t.textContent = `@@SVG${svgs.push(s.outerHTML) - 1}@@`; s.replaceWith(t) })
  doc.querySelectorAll('script, style, .mermaidTooltip').forEach(e => e.remove())
  doc.querySelectorAll('.tag').forEach(e => { e.after(' '); (e.closest('article, section, div.item') ?? doc.body).append(Object.assign(doc.createElement('i'), { hidden: true, className: 'kept-tag', title: e.textContent.trim() })); e.remove() })
  const BLOCK = /^(P|DIV|UL|OL|LI|H\d|SECTION|ARTICLE|FIGURE|DL|DT|DD|DETAILS|SUMMARY|TABLE|TBODY|THEAD|TR|TD|TH|PRE|HEADER|FOOTER|NAV|BR)$/
  const clean = s => s.replace(/\s+/g, ' ').trim()
  // Every digest was marked up differently, but the words are the same, so flatten to lines and read those.
  const lines = root => {
    const out = ['']
    const walk = n => {
      if (n.nodeType === 3) { out[out.length - 1] += n.textContent.replace(/\s+/g, ' '); return }
      if (n.nodeType !== 1) return
      const block = BLOCK.test(n.tagName)
      if (block) out.push(n.tagName === 'LI' ? '- ' : '')
      const mark = n.tagName === 'CODE' && !n.textContent.includes('`') ? '`' : /^(B|STRONG)$/.test(n.tagName) ? '**' : ''
      if (mark && n.textContent.trim()) { out[out.length - 1] += mark + clean(n.textContent) + mark; return }
      n.childNodes.forEach(walk)
      if (block) out.push('')
    }
    root.childNodes.forEach(walk)
    return out.map(clean).filter(l => l && l !== '-')
  }
  const strip = s => s.replace(/\*\*/g, '').trim()
  const LABELS = [['tldr', /^TL;?\s?DR\b/i], ['problem', /^The problem\b/i], ['how', /^How it works\b/i], ['takeaways', /^Key takeaways?\b/i],
    ['ask', /^(?:\p{Extended_Pictographic}\uFE0F?\s*)?Interview(?: angle| question)?\b/iu], ['tryIt', /^(?:\p{Extended_Pictographic}\uFE0F?\s*)?Try it\b/iu]]
  const svgOf = ls => { const m = ls.join(' ').match(/@@SVG(\d+)@@/); return m ? { svg: svgs[m[1]] } : undefined }
  const text = ls => ls.filter(l => !/^@@SVG/.test(l)).join('\n\n').replace(/(^|\n)(- [^\n]*)\n\n(?=- )/g, '$1$2\n').replace(/(- [^\n]*)\n\n(?=- )/g, '$1\n')

  const roots = [...doc.querySelectorAll('h2')].map(h2 => h2.closest('article, section, div.item') ?? h2.parentElement)
  const items = [], tocScore = [...doc.querySelectorAll('.toc li, nav li')].map(li => li.textContent.match(/(\d+)\s*\/\s*10/)?.[1])
  for (const el of new Set(roots)) {
    const h2 = el.querySelector('h2'), all = lines(el)
    if (!all.some(l => LABELS[0][1].test(strip(l)))) continue
    const sec = { head: [] }
    let at = 'head'
    for (const l of all) {
      const hit = LABELS.find(([, re]) => re.test(strip(l)))
      if (hit && (hit[0] !== at)) {
        at = hit[0]; sec[at] ??= []
        // "**Try it:** Do this" keeps "Do this"; "**Interview angle — Q:** How ..." keeps "Q: How ..."
        const rest = l.replace(/^\*\*/, '').replace(hit[1], '').replace(/^\s*[:.—–-]*\s*(?=Q:)/, '').replace(/^\s*[:.]*\s*\*\*\s*[:.]*\s*/, '').replace(/^\s*[:.—–]\s*/, '').replace(/^Q:\*\*/, 'Q:').trim()
        if (rest && !/^\([^)]*\)$/.test(rest)) sec[at].push(rest) // drops "(what happened)" after a heading
      } else sec[at].push(l)
    }
    const diagram = svgOf(all), head = strip(sec.head.join(' · ')), links = [...el.querySelectorAll('a[href^="http"]')]
    const tags = [...new Set([...el.querySelectorAll('.kept-tag')].map(t => t.title.toUpperCase()).map(t => t === 'AI' ? 'AI-ENG' : t))].filter(t => ['HLD', 'LLD', 'AI-ENG', 'SDE'].includes(t))
    const ask = strip((sec.ask ?? []).join('\n')).replace(/^\s*["“]?Q\d*[:.]\s*/, '').replace(/\nQ\d*[:.]\s*/, '\n').trim()
    const cut = ask.search(/\n/) > 0 ? ask.search(/\n/) : ask.indexOf('?') + 1
    items.push({
      id: (/^i\d+$/.test(el.id) ? '' : el.id || h2.id || '').toLowerCase().replace(/[^a-z0-9-]/g, '') || clean(h2.textContent).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-?\d+-|^-|-$/g, '').split('-').slice(0, 6).join('-'),
      title: clean(h2.textContent).replace(/^#?\d+[.)]\s*/, ''), url: links[0]?.href ?? '', tags, _head: head,
      practical: Number(head.match(/practical\s*:?\s*(\d)/i)?.[1]) || undefined, interview: Number(head.match(/interview\s*:?\s*(\d)/i)?.[1]) || undefined,
      tldr: strip(text(sec.tldr ?? [])).replace(/\n+/g, ' '), problem: text(sec.problem ?? []), how: text(sec.how ?? []), diagram,
      takeaways: (sec.takeaways ?? []).map(l => l.replace(/^- /, '')).filter(l => !/^@@SVG/.test(l)),
      question: ask.slice(0, cut).trim().replace(/^["“]|["”]$/g, ''), answer: ask.slice(cut).trim().replace(/^["”]?\s*A\d*[:.]\s*/, '').replace(/\n/g, '\n\n'),
      tryIt: text((sec.tryIt ?? []).filter(l => !/^(?:Link:\s*)?https?:/i.test(strip(l)))),
    })
  }

  // Concept: the h2 with "concept" near it that is not a story. Revision: everything after the heading that says revision or flashcards.
  const h2s = [...doc.querySelectorAll('h2')], isRev = h => /revision|flash\s?cards/i.test(h.textContent)
  const revH = h2s.findLast(isRev), conH = h2s[h2s.indexOf(revH) - 1]
  const conRoot = conH.closest('section, article, div.item') ?? conH.parentElement, conLines = lines(conRoot)
  const t = clean(conH.textContent), from = conLines.findIndex(l => strip(l) === t)
  const conBody = conLines.slice(from + 1).filter(l => !/^(HLD|LLD|AI-ENG|SDE|AI)+\b/.test(strip(l)) && !isRev({ textContent: l }))
  const revLines = lines(revH.closest('section, article, div.item') ?? revH.parentElement).map(strip)
  const start = revLines.findIndex(l => l === clean(revH.textContent))
  const cards = []
  for (const raw of revLines.slice(start + 1)) {
    const l = raw.replace(/^- /, '').replace(/^\d+$/, '').trim()
    if (!l || /^(answer|#|question)$/i.test(l) || /^(Sources?|Curated|Generated|Summaries|All summaries|Figures)\b/.test(l)) continue
    const q = /\?["”’)]*$/.test(l) || /^(Q\d+|\d)[.:]/.test(l)
    // A question starts a card; until it has an answer, the next line belongs to it.
    if (!cards.length || (cards.at(-1).a && (q || cards.at(-1).a))) cards.push({ q: l.replace(/^(Q\s?\d*|\d+)[.:]\s*/, ''), a: '' })
    else cards.at(-1).a = l.replace(/^A\d*[.:]\s*/, '')
  }
  return { digest: {
    items, concept: { title: t.replace(/^[^\p{L}\p{N}]*Concept of the day:?\s*/iu, '').replace(/^./, c => c.toUpperCase()), body: text(conBody), diagram: svgOf(conLines) }, cards,
  }, scores: tocScore }
}

/** Keeps the drawing, drops its baked-in colours and anything that could run. Colours come from digest.css. */
function cleanSvg(source, prefix) {
  const svg = new DOMParser().parseFromString(`<body>${source}`, 'text/html').querySelector('svg')
  if (!svg) return null
  const kind = (svg.getAttribute('aria-roledescription') || 'flowchart').replace(/-v2$/, '').replace(/Diagram$/, '').toLowerCase()
  const modern = svg.hasAttribute('data-mermaid-version')
  const OK = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polygon', 'polyline', 'text', 'tspan', 'marker', 'defs', 'foreignobject', 'div', 'span', 'p', 'br', 'b', 'i', 'em', 'strong', 'code', 'title'])
  const ATTR = /^(d|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|dx|dy|width|height|points|transform|viewbox|class|id|fill|fill-opacity|stroke|stroke-width|stroke-dasharray|stroke-linecap|stroke-linejoin|opacity|text-anchor|dominant-baseline|alignment-baseline|marker-end|marker-start|orient|refx|refy|markerwidth|markerheight|markerunits|font-size|font-weight|font-family|font-style|filter|xmlns|style)$/i
  const used = new Set([...svg.outerHTML.matchAll(/url\((?:&quot;|["'])?#([^)"'&]+)/g)].map(m => m[1]))
  for (const el of [...svg.querySelectorAll('*')].reverse()) {
    const name = el.tagName.toLowerCase()
    if (!OK.has(name) || (name === 'marker' && !used.has(el.id))) { el.remove(); continue }
    for (const a of [...el.attributes]) {
      if (!ATTR.test(a.name) || /javascript:|expression\(|url\((?!["']?#)/i.test(a.value)) { el.removeAttribute(a.name); continue }
      if (a.name === 'style') {
        // Old diagrams: keep layout only. New ones already read their colours from CSS variables.
        const keep = modern ? a.value : a.value.split(';').filter(d => /^\s*(text-anchor|font-size|font-weight|display|white-space|line-height|max-width|text-align|width|stroke-dasharray)\s*:/.test(d) && !/stroke-dasharray:\s*(1,\s*)?0/.test(d)).join(';')
        keep.trim() ? el.setAttribute('style', keep) : el.removeAttribute('style')
      }
      if (!modern && /^(fill|stroke)$/.test(a.name) && a.value !== 'none') el.removeAttribute(a.name)
      if (a.name === 'id' && !used.has(a.value)) el.removeAttribute('id')
      if (a.name === 'class' && !a.value.trim()) el.removeAttribute('class')
    }
  }
  svg.querySelectorAll('defs, g').forEach(g => { if (!g.children.length && !g.textContent.trim()) g.remove() })
  const [, , w, h] = (svg.getAttribute('viewBox') ?? '0 0 700 400').split(/[\s,]+/).map(Number)
  const style = modern ? (svg.getAttribute('style') ?? '').replace(/max-width:[^;]+;?/, '') : ''
  for (const a of [...svg.attributes]) if (!/^(viewBox|xmlns)$/.test(a.name) && !(modern && /^font-/.test(a.name))) svg.removeAttribute(a.name)
  svg.setAttribute('class', `dg-svg ${modern ? 'dg-m13' : 'dg-m11'} dg-${kind.replace(/[^a-z]/g, '')}`)
  if (style) svg.setAttribute('style', style)
  svg.setAttribute('aria-hidden', 'true')
  let out = svg.outerHTML
  for (const id of used) out = out.replaceAll(`id="${id}"`, `id="${prefix}${id.replace(/\W/g, '')}"`).replaceAll(new RegExp(`url\\((?:&quot;|["'])?#${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:&quot;|["'])?\\)`, 'g'), `url(#${prefix}${id.replace(/\W/g, '')})`)
  out = out.replace(/(\d+\.\d{2})\d+/g, '$1')
  return { svg: out, width: Math.round(w), height: Math.round(h) }
}

// ---------- main ----------
const browser = await chromium.launch(), page = await browser.newPage()
page.on('pageerror', e => console.warn('  page:', e.message))
await page.addScriptTag({ path: 'node_modules/mermaid/dist/mermaid.min.js' })
await page.evaluate(() => mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', fontFamily: 'Arial, Helvetica, sans-serif' }))

let bad = 0
for (const [date, file] of days) {
  const out = `${OUT}/${date}.json`
  if (existsSync(out) && !force) { console.log(`${date}  already imported`); continue }
  const raw = readFileSync(file, 'utf8')
  const { digest: d, scores } = file.endsWith('.json') ? { digest: JSON.parse(raw) } : await page.evaluate(legacy, raw)
  d.date = date
  let n = 0
  for (const it of [...d.items, d.concept].filter(Boolean)) {
    const g = it.diagram; n++
    if (!g) continue
    let svg = g.svg
    if (g.mermaid) {
      try { svg = await page.evaluate(async ([src, id]) => (await mermaid.render(id, src)).svg, [g.mermaid, `m${n}`]) }
      catch (e) { console.warn(`${date}  diagram ${n} does not parse: ${e.message.split('\n')[0]}`); bad++; svg = null }
    }
    const done = svg && await page.evaluate(`(${cleanSvg})(${JSON.stringify(svg)}, ${JSON.stringify(`d${n}-`)})`)
    if (done) it.diagram = { ...(g.mermaid && { mermaid: g.mermaid }), ...(g.caption && { caption: g.caption }), ...done }
    else delete it.diagram
  }
  d.items.forEach((it, i) => {
    if (it._head !== undefined) { // old HTML: source, date and reading time sit in one line of text
      const h = it._head.replace(it.title, ' ')
      it.published = h.match(/\d{1,2}(?:\s*[–-]\s*\d{1,2})?\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:\s+20\d\d)?/)?.[0]
        ?? h.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? (\d{1,2}),? (20\d\d)/)?.slice(1).join(' ').replace(/^(\w+) (\d+) (\d+)$/, '$2 $1 $3')
      if (it.published && !/20\d\d/.test(it.published)) it.published += ` ${date.slice(0, 4)}`
      it.minutes = Number(h.match(/(\d+)\s*[- ]?min/)?.[1]) || undefined
      it.source = h.split(/\s·\s|\s\|\s/).map(x => x.replace(/^(?:HLD|LLD|AI-ENG|AI|SDE|\s)+(?=\b|$)/, '').replace(/^[·\s]*(?:Source:)?\s*/i, '').trim())
        .find(x => x && !/^#?\d|^score|^practical|^interview|https?:|\bmin\b|^\(|^[A-Z][a-z]{2} \d/i.test(x)) ?? ''
      it.score = Number(scores?.[i]) || undefined
      delete it._head
    }
  })
  const { title = '', summary = '', items, concept, cards } = d
  writeFileSync(out, JSON.stringify({ date, title, summary, items, concept, cards }, null, 1) + '\n')
  console.log(`${date}  ${items.length} stories, ${n - items.length} concept, ${cards.length} cards`)
}
await browser.close()
process.exit(bad ? 1 : 0)
