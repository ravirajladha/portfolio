// Builds src/content/digest/index.json: the small list that /daily, the sitemap and the feed read.
// Runs by itself before `npm run dev` and `npm run build`; the file is not kept in git.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

const DIR = 'src/content/digest', seen = new Map()
const days = readdirSync(DIR).filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort().map(f => {
  const d = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8'))
  const words = JSON.stringify(d, (k, v) => ['svg', 'mermaid', 'url'].includes(k) ? undefined : v).split(/\s+/).length
  const stories = d.items.map(({ id, title, source, tags, url }) => {
    const key = url.replace(/[?#].*$/, '').replace(/\/$/, ''), before = seen.get(key)
    if (!before) seen.set(key, d.date)
    return { id, title, source, tags, ...(before && { before }) }
  })
  return { date: d.date, title: d.title, summary: d.summary, minutes: Math.round(words / 210), concept: d.concept?.title, stories }
})
writeFileSync(`${DIR}/index.json`, JSON.stringify(days.reverse()))
console.log(`digest index: ${days.length} days, ${seen.size} different stories`)
