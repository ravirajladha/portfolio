// Checks every digest before it goes public: nothing missing, nothing personal, nothing unsafe.
//   npm run check:digest               all days
//   npm run check:digest -- 2026-12-28 one day
import { readFileSync, readdirSync } from 'node:fs'
import { TAGS, blocks } from '../src/digest/render.js'

const DIR = 'src/content/digest', only = process.argv[2]
// Words that only make sense to the person the digest was first written for. Rewrite the sentence for any reader.
const PERSONAL = /hair-?\s?care|\bfreelance\b|shiprocket|\bM\.?Tech\b|\bRavi\b|side projects?\b|your (?:own )?Laravel (?:work|world|hair)|\bmy (?:project|stack|work|job|company|degree)\b|not your stack|drive\.google|trig_|lobste\.?rs[^.]*(?:block|robots)/i
let problems = 0

for (const f of readdirSync(DIR).filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f) && (!only || f.startsWith(only)))) {
  const d = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8')), out = []
  const say = (where, what) => out.push(`   ${where}: ${what}`)
  if (d.date + '.json' !== f) say('date', `is ${d.date}`)
  if (!d.title) say('title', 'missing'); else if (d.title.length > 75) say('title', `${d.title.length} characters, keep it under 75`)
  if (!d.summary) say('summary', 'missing'); else if (d.summary.length < 90 || d.summary.length > 165) say('summary', `${d.summary.length} characters, aim for 90 to 165`)
  if (d.items.length < 3 || d.items.length > 10) say('stories', `${d.items.length}`)
  const ids = d.items.map(i => i.id)
  if (new Set([...ids, 'concept', 'revise']).size !== ids.length + 2) say('ids', 'not unique')
  d.items.forEach((it, i) => {
    const at = `story ${i + 1} (${it.id})`
    for (const k of ['title', 'source', 'published', 'url', 'tldr', 'problem', 'how', 'question', 'answer', 'tryIt']) if (!it[k]?.trim?.()) say(at, `no ${k}`)
    if (!/^https?:\/\/[^\s]+$/.test(it.url ?? '')) say(at, `bad link ${it.url}`)
    if (!it.tags?.length || it.tags.some(t => !TAGS[t])) say(at, `tags ${it.tags}`)
    if (!it.minutes) say(at, 'no reading time')
    if (!it.diagram?.svg) say(at, 'no diagram')
    if (it.takeaways?.length < 2 || it.takeaways?.length > 5) say(at, `${it.takeaways?.length} takeaways`)
  })
  if (!d.concept?.title || (d.concept.body ?? '').length < 300) say('concept', 'missing or very short')
  if (d.cards?.length < 3 || d.cards?.some(c => !c.q || !c.a)) say('cards', 'missing questions or answers')
  const walk = (v, path) => {
    if (path.endsWith('.svg')) { if (/<script|\son\w+=|javascript:|https?:\/\/(?!www\.w3\.org)/i.test(v)) say(path, 'unsafe diagram'); return }
    if (typeof v === 'string') {
      const hit = v.match(PERSONAL); if (hit) say(path, `personal wording "…${v.slice(Math.max(0, hit.index - 40), hit.index + 60).replace(/\n/g, ' ')}…"`)
      if (/@@SVG|\[object|undefined/.test(v)) say(path, 'leftover from the import')
      const prose = v.replace(/`[^`]*`/g, '')
      if (((prose.match(/\*\*/g) ?? []).length % 2) || /<strong><\/strong>/.test(blocks(v))) say(path, `unbalanced ** in "${v.slice(0, 60)}"`)
    } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`)
  }
  walk(d, '')
  if (out.length) { problems += out.length; console.log(`${d.date}\n${out.join('\n')}`) }
}
console.log(problems ? `\n${problems} to fix` : 'digests: all good')
process.exit(problems ? 1 : 0)
