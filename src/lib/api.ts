// Talks to the small API in server/ (same origin, under /api).

export type ContactForm = { name: string; email: string; topic: string; message: string; website: string }

export async function sendMessage(form: ContactForm): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const r = await fetch('/api/contact', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, page: location.pathname }),
    })
    if (r.ok) return { ok: true }
    if (r.status === 422) return { ok: false, error: 'Please check your name, email and message (at least 10 characters).' }
    const j = await r.json().catch(() => null)
    return { ok: false, error: j?.detail ?? 'Something went wrong. Please email me directly.' }
  } catch {
    return { ok: false, error: 'Could not reach the server. Please email me directly.' }
  }
}

export type Row = { key: string; views: number; visitors: number }
export type Reading = Row & { seconds: number | null; scroll: number | null; total_seconds: number; read: number | null }
export type PageRow = Reading & { entries: number; before: number | null }
export type SectionRow = Reading & { pages: number }
type Count = { key: string; views: number }
export type PageDetail = Omit<Reading, 'key'> & {
  path: string; days: number; per_day: { day: string; views: number; seconds: number }[]; time_spread: number[]; scroll_spread: number[]
  came_from: Count[]; went_to: Count[]; sources: Count[]; countries: Count[]; devices: Count[]; events: { name: string; label: string; views: number }[]
}
export type Msg = { id: number; at: string; name: string; email: string; topic: string; message: string; page: string | null; status: string }
export type Headline = { views: number; visitors: number; visits: number; seconds: number | null; one_page: number | null }
export type VisitRow = {
  at: string; country: string | null; device: string; os: string | null; browser: string | null; from: string; seconds: number | null; live: boolean
  pages: { path: string; seconds: number | null }[]; events: { name: string; label: string }[]
}
export type Summary = {
  days: number; since: string | null; truncated: boolean
  now: { people: number; pages: string[] }
  totals: Headline & { views_all_time: number; messages: number; messages_new: number }
  previous: Headline | null
  per_day: { day: string; views: number; visitors: number; seconds: number }[]; per_hour: number[]
  pages: PageRow[]; sections: SectionRow[]; stories: Row[]; sources: Row[]; countries: Row[]; devices: Row[]; browsers: Row[]; systems: Row[]
  clicks: { name: string; label: string; views: number }[]; visits: VisitRow[]; messages: Msg[]
}

/** null means the key was refused; a network or server fault throws. */
export async function getSummary(key: string, days: number): Promise<Summary | null> {
  const r = await fetch(`/api/admin/summary?days=${days}`, { headers: { 'X-Admin-Key': key } })
  if (r.status === 401) return null
  if (!r.ok) throw new Error(`Server answered ${r.status}`)
  return r.json()
}

/** One page, or a whole section when the path ends in /* */
export async function getPage(key: string, path: string, days: number): Promise<PageDetail> {
  const r = await fetch(`/api/admin/page?days=${days}&path=${encodeURIComponent(path)}`, { headers: { 'X-Admin-Key': key } })
  if (!r.ok) throw new Error(`Server answered ${r.status}`)
  return r.json()
}

export async function downloadCsv(key: string, days: number) {
  const r = await fetch(`/api/admin/export.csv?days=${days}`, { headers: { 'X-Admin-Key': key } })
  if (!r.ok) throw new Error(`Server answered ${r.status}`)
  const url = URL.createObjectURL(await r.blob())
  Object.assign(document.createElement('a'), { href: url, download: `website-visits-${days}-days.csv` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function setMessageStatus(key: string, id: number, status: string) {
  await fetch(`/api/admin/messages/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-Admin-Key': key }, body: JSON.stringify({ status }) })
}
