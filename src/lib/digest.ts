// Daily digests. One JSON file per day in src/content/digest, loaded only when that day is opened,
// so the site does not grow with every digest. See docs/digest-guide.md.
import type { Digest } from '../digest/render'

export type DayStory = { id: string; title: string; source: string; tags: string[]; before?: string }
export type Day = { date: string; title: string; summary: string; minutes: number; concept?: string; stories: DayStory[] }

const indexFile = import.meta.glob('../content/digest/index.json', { import: 'default' }) as Record<string, () => Promise<Day[]>>
const files = import.meta.glob('../content/digest/2*.json', { import: 'default' }) as Record<string, () => Promise<Digest>>

export const cache: { days?: Day[]; digests: Map<string, Digest | null> } = { digests: new Map() }

export async function loadDays() {
  return (cache.days ??= await (Object.values(indexFile)[0]?.() ?? Promise.resolve([])))
}

export async function loadDigest(date: string) {
  if (!cache.digests.has(date)) {
    const [days, d] = await Promise.all([loadDays(), files[`../content/digest/${date}.json`]?.()])
    const known = days.find(x => x.date === date)
    cache.digests.set(date, d ? { ...d, items: d.items.map((it, i) => ({ ...it, before: known?.stories[i]?.before })) } : null)
  }
  return cache.digests.get(date) ?? null
}

/** Called before the first render: the page already holds the finished HTML, so don't replace it with an empty one. */
export async function preload(path: string) {
  const m = path.match(/^\/daily(?:\/(\d{4}-\d\d-\d\d))?\/?$/)
  if (m) await (m[1] ? loadDigest(m[1]) : loadDays())
}
