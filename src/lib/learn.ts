// The Learn section: courses ("tracks") built from Markdown folders. See docs/learn-style.md.
//
//   src/content/learn/<track>/_track.md                    title, summary, status (live | soon)
//   src/content/learn/<track>/<NN-category>/_category.md   title, summary
//   src/content/learn/<track>/<NN-category>/<NN-lesson>.md title, summary, minutes, level
//
// Add a track (e.g. HLD) by adding a folder; nothing else needs to change.

export type Lesson = {
  track: string; category: string; slug: string; path: string
  title: string; summary: string; minutes: number; level: string; body: string
}
export type Category = { track: string; slug: string; title: string; summary: string; lessons: Lesson[] }
export type Track = { slug: string; title: string; summary: string; status: 'live' | 'soon'; order: number; categories: Category[]; lessons: Lesson[] }

const files = import.meta.glob(['../content/learn/*/_track.md', '../content/learn/*/*/*.md'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>

function front(raw: string): { meta: Record<string, string>; body: string } {
  const [, head = '', body = raw] = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/) ?? []
  const meta = Object.fromEntries(head.split(/\r?\n/).filter(l => l.includes(':')).map(l => {
    const i = l.indexOf(':')
    return [l.slice(0, i).trim(), l.slice(i + 1).replace(/\s+#.*$/, '').trim()]
  }))
  return { meta, body }
}

// "02-open-closed" -> "Open closed" (fallback when a title is missing)
const pretty = (slug: string) => slug.replace(/^\d+-/, '').replace(/-/g, ' ').replace(/^./, c => c.toUpperCase())

const trackMap = new Map<string, Track>()
const catMap = new Map<string, Category>()
const getTrack = (slug: string) => {
  if (!trackMap.has(slug)) trackMap.set(slug, { slug, title: pretty(slug), summary: '', status: 'live', order: 99, categories: [], lessons: [] })
  return trackMap.get(slug)!
}
const getCat = (track: string, slug: string) => {
  const key = `${track}/${slug}`
  if (!catMap.has(key)) {
    const c: Category = { track, slug, title: pretty(slug), summary: '', lessons: [] }
    catMap.set(key, c)
    getTrack(track).categories.push(c)
  }
  return catMap.get(key)!
}

for (const [file, raw] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
  const parts = file.split('/content/learn/')[1].replace(/\.md$/, '').split('/')
  const { meta, body } = front(raw)
  if (parts.length === 2) {
    const t = getTrack(parts[0])
    Object.assign(t, { title: meta.title ?? t.title, summary: meta.summary ?? '', status: meta.status === 'soon' ? 'soon' : 'live', order: Number(meta.order) || 99 })
  } else if (parts[2] === '_category') {
    const c = getCat(parts[0], parts[1])
    Object.assign(c, { title: meta.title ?? c.title, summary: meta.summary ?? '' })
  } else {
    const [track, category, slug] = parts
    const lesson: Lesson = {
      track, category, slug, path: `/learn/${track}/${category}/${slug}`,
      title: meta.title ?? pretty(slug), summary: meta.summary ?? '', minutes: Number(meta.minutes) || 5,
      level: meta.level ?? 'Beginner', body,
    }
    getCat(track, category).lessons.push(lesson)
  }
}

export const tracks: Track[] = [...trackMap.values()]
  .map(t => {
    t.categories.sort((a, b) => a.slug.localeCompare(b.slug)).forEach(c => c.lessons.sort((a, b) => a.slug.localeCompare(b.slug)))
    t.categories = t.categories.filter(c => c.lessons.length > 0)
    t.lessons = t.categories.flatMap(c => c.lessons)
    return t
  })
  .sort((a, b) => (a.status === b.status ? a.order - b.order || a.slug.localeCompare(b.slug) : a.status === 'live' ? -1 : 1))

export const findTrack = (slug?: string) => tracks.find(t => t.slug === slug)

// Progress is kept in this browser only (localStorage), so no account is needed.
const KEY = 'learn-done'
export const readDone = (): Set<string> => {
  try { return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]')) } catch { return new Set() }
}
export const writeDone = (done: Set<string>) => localStorage.setItem(KEY, JSON.stringify([...done]))
