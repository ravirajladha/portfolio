// Visitor tracking for the private stats page. No cookies, and nothing that names a person:
// the server turns address + browser into a hash that changes every day.

const post = (url: string, body: object) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).catch(() => {})

const id = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')

const sessionId = () => {
  try {
    let s = sessionStorage.getItem('sid')
    if (!s) { s = id(); sessionStorage.setItem('sid', s) }
    return s
  } catch { return undefined }
}

// ---------- leaving out Ravi's own visits (switched on by opening /admin) ----------
const SKIP = 'skipTracking'
export const isSkipped = () => { try { return localStorage.getItem(SKIP) === 'yes' } catch { return false } }
export const skipWasChosen = () => { try { return localStorage.getItem(SKIP) !== null } catch { return true } }
export const setSkipped = (on: boolean) => { try { localStorage.setItem(SKIP, on ? 'yes' : 'no') } catch { /* private mode */ } }

// ---------- page views, with the time a page is really on screen ----------
const MAX_SECONDS = 3600
let page: { view: string; path: string; ms: number; since: number | null; scroll: number; sent: string } | null = null

const measureScroll = () => {
  if (!page) return
  const el = document.documentElement
  page.scroll = Math.max(page.scroll, Math.min(100, Math.round(((scrollY + innerHeight) / el.scrollHeight) * 100)))
}

function report() {
  if (!page) return
  const now = performance.now()
  if (page.since !== null) { page.ms += now - page.since; page.since = document.hidden ? null : now }
  const seconds = Math.min(MAX_SECONDS, Math.round(page.ms / 1000)), key = `${seconds}/${page.scroll}`
  if (key === page.sent) return // nothing new: hidden tab, or past the hour
  page.sent = key
  post('/api/leave', { view: page.view, seconds, scroll: page.scroll })
}

/** Starts a page view and closes the one before it. Never throws: analytics must not break the page. */
export function trackVisit(path: string) {
  try {
    report()
    page = null
    if (path.startsWith('/admin') || isSkipped()) return
    page = { view: id(), path, ms: 0, since: document.hidden ? null : performance.now(), scroll: 0, sent: '' }
    const q = new URLSearchParams(location.search)
    post('/api/visit', {
      path, view: page.view, session: sessionId(), referrer: document.referrer || null,
      source: q.get('utm_source') ?? q.get('ref'), tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
    setTimeout(measureScroll, 1500) // short pages are read without scrolling
  } catch { /* never mind */ }
}

const event = (name: string, label: string) => {
  if (page && label) post('/api/event', { name, label, path: page.path, session: sessionId() })
}

/** Called when someone has stayed on one digest story long enough to have read some of it. */
export const storyRead = (title: string) => { if (!isSkipped()) event('story', title.slice(0, 150)) }

/** Page-wide listeners. Call once; returns the clean-up. */
export function startTracking() {
  const visibility = () => { if (document.hidden) report(); else if (page && page.since === null) page.since = performance.now() }
  const click = (e: MouseEvent) => {
    const a = (e.target as Element | null)?.closest?.('a')
    if (!a?.href) return
    const url = new URL(a.href)
    if (url.protocol === 'mailto:') event('contact', 'email link')
    else if (url.protocol === 'tel:') event('contact', 'phone link')
    else if (!url.protocol.startsWith('http')) return
    else if (a.hasAttribute('download') || /\.(pdf|apk|zip)$/i.test(url.pathname)) event('download', url.pathname.split('/').filter(Boolean).pop() ?? url.host)
    else if (url.origin !== location.origin) event('outbound', url.host.replace(/^www\./, '') + url.pathname.replace(/\/$/, ''))
    else if (url.pathname.startsWith('/lab-files/')) event('lab', url.pathname.slice(11).replace('.html', '') + ': opened full screen')
  }
  // Lab pieces run in a frame on the same site and may say { lab: 'tour started' }.
  const message = (e: MessageEvent) => {
    if (e.origin === location.origin && typeof e.data?.lab === 'string') event('lab', `${location.pathname.split('/')[2] ?? 'lab'}: ${e.data.lab.slice(0, 60)}`)
  }
  const beat = setInterval(() => { if (!document.hidden) report() }, 30_000)
  document.addEventListener('visibilitychange', visibility)
  document.addEventListener('click', click, true)
  addEventListener('pagehide', report)
  addEventListener('scroll', measureScroll, { passive: true })
  addEventListener('message', message)
  return () => {
    clearInterval(beat)
    document.removeEventListener('visibilitychange', visibility)
    document.removeEventListener('click', click, true)
    removeEventListener('pagehide', report)
    removeEventListener('scroll', measureScroll)
    removeEventListener('message', message)
  }
}
