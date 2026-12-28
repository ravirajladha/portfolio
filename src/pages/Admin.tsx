import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { downloadCsv, getSummary, setMessageStatus, type Row, type Summary } from '../lib/api'
import { isSkipped, setSkipped, skipWasChosen } from '../lib/track'
import { topics } from '../components/ContactForm'
import { PageWindow, Pages, Sections, duration, usePageNames } from '../components/AdminPages'

// Private stats page at /admin. Not linked from the site. The server checks the key on every request.
// A private link looks like /admin#key=... : browsers never send the part after # to any server, so it
// stays out of access logs. It is read once, kept for this tab only, and removed from the address bar.

function firstKey() {
  const m = location.hash.match(/^#key=([\w-]+)$/)
  if (m) { sessionStorage.setItem('adminKey', m[1]); history.replaceState(history.state, '', '/admin') }
  return sessionStorage.getItem('adminKey') ?? ''
}

const RANGES = [[1, 'Today'], [7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '1 year']] as const
const regions = new Intl.DisplayNames(['en'], { type: 'region' })
const country = (c: string) => { try { return regions.of(c) ?? c } catch { return c } }
const plural = (n: number, one: string, many = one + 's') => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`
const dayName = (ymd: string) => new Date(ymd + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const hourName = (h: number) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`
const CLICK: Record<string, string> = { outbound: 'Went to', download: 'Downloaded', contact: 'Used', lab: 'Lab,', story: 'Read' }

type Col = { label: string; tick: string; minor?: boolean; value: number; tip: ReactNode }

function Columns({ cols }: { cols: Col[] }) {
  const top = Math.max(...cols.map(c => c.value), 1)
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find(s => top / s <= 4) ?? Math.ceil(top / 4)
  const max = Math.ceil(top / step) * step
  return (
    <div className="ad-chart" aria-hidden="true">
      <div className="plot">
        {Array.from({ length: max / step }, (_, i) => (i + 1) * step).map(v => <div key={v} className="line" style={{ bottom: `${(v / max) * 100}%` }}><span>{v}</span></div>)}
        {cols.map(c => (
          <div key={c.label} className="col">
            <i style={{ height: `${(c.value / max) * 100}%` }} />
            {c.tick && <small className={c.minor ? 'minor' : ''}>{c.tick}</small>}
            <div className="tip">{c.tip}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

type DayRow = { day: string; views: number; visitors?: number; seconds: number }
const METRICS = [['views', 'Page views'], ['visitors', 'Visitors'], ['minutes', 'Minutes read']] as const
type Metric = typeof METRICS[number][0]

function DayChart({ rows, metric }: { rows: DayRow[]; metric: Metric }) {
  // Past three months, single days get too thin to read, so add them up by week.
  const size = rows.length > 92 ? 7 : 1, groups: DayRow[][] = []
  for (let end = rows.length; end > 0; end -= size) groups.unshift(rows.slice(Math.max(0, end - size), end))
  const every = Math.ceil(groups.length / 8), sum = (g: DayRow[], k: 'views' | 'visitors' | 'seconds') => g.reduce((a, d) => a + (d[k] ?? 0), 0)
  return <Columns cols={groups.map((g, i) => {
    const minutes = Math.round(sum(g, 'seconds') / 60), label = size > 1 ? `Week to ${dayName(g[g.length - 1].day)}` : dayName(g[0].day)
    return {
      label: g[0].day, tick: i % every === 0 ? dayName(g[0].day) : '', minor: i % (every * 2) !== 0, value: metric === 'minutes' ? minutes : sum(g, metric),
      tip: <>{label}<br />{plural(sum(g, 'views'), 'view')}{size === 1 && g[0].visitors !== undefined && <>, {plural(g[0].visitors, 'visitor')}</>}<br />{duration(sum(g, 'seconds'))} read</>,
    }
  })} />
}

function Days({ data }: { data: Summary }) {
  const [metric, setMetric] = useState<Metric>('views')
  return (
    <section className="ad-card">
      <div className="ad-title"><h2>{METRICS.find(m => m[0] === metric)![1]} per {data.per_day.length > 92 ? 'week' : 'day'}</h2>
        <div role="group" aria-label="Show in the chart">{METRICS.map(([k, label]) => <button key={k} className={`button ${metric === k ? 'primary' : ''}`} aria-pressed={metric === k} onClick={() => setMetric(k)}>{label}</button>)}</div></div>
      <p className="note">Days start at midnight in India.{metric === 'minutes' && ' Reading time is recorded since 28 December 2026.'}{metric === 'visitors' && data.per_day.length > 92 && ' Someone who came on several days is counted on each of them.'}</p>
      <DayChart rows={data.per_day} metric={metric} />
      <details>
        <summary>Show as a table</summary>
        <table><thead><tr><th>Day</th><th>Views</th><th>Visitors</th><th>Time read</th></tr></thead>
          <tbody>{data.per_day.filter(d => d.views).reverse().map(d => <tr key={d.day}><td>{dayName(d.day)}</td><td>{d.views}</td><td>{d.visitors}</td><td>{duration(d.seconds)}</td></tr>)}</tbody></table>
      </details>
    </section>
  )
}

function Bars({ title, note, rows, empty, name = k => k }: { title: string; note?: string; rows: Row[]; empty: string; name?: (k: string) => string }) {
  const max = Math.max(1, ...rows.map(r => r.views))
  return (
    <section className="ad-card">
      <h2>{title}</h2>
      <p className="note">{note ?? 'Counted in visits.'}</p>
      {rows.length === 0 && <p className="small">{empty}</p>}
      {rows.map(r => <div key={r.key} className="ad-bar"><i style={{ width: `${(r.views / max) * 100}%` }} /><span title={name(r.key)}>{name(r.key)}</span><span>{r.views.toLocaleString('en-IN')}</span></div>)}
    </section>
  )
}

const PARTS = [['overview', 'Overview'], ['sections', 'Sections'], ['pages', 'Pages'], ['audience', 'Audience'], ['visits', 'Visits'], ['messages', 'Messages']] as const

/** Stays under the site menu, jumps to a part of the page and marks the part on screen. */
function AdminNav({ unread }: { unread: number }) {
  const [at, setAt] = useState('overview')
  const bar = useRef<HTMLElement>(null)
  useEffect(() => {
    const look = () => {
      const line = (bar.current?.getBoundingClientRect().bottom ?? 120) + 40
      const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 4
      const passed = PARTS.filter(([id]) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= line)
      setAt(end ? 'messages' : passed.at(-1)?.[0] ?? 'overview')
    }
    look()
    addEventListener('scroll', look, { passive: true }); addEventListener('resize', look)
    return () => { removeEventListener('scroll', look); removeEventListener('resize', look) }
  }, [])
  useEffect(() => {
    const el = bar.current?.querySelector<HTMLElement>('[aria-current]')
    if (el && bar.current) bar.current.scrollTo({ left: el.offsetLeft - 40 }) // keep the marked item in view on a phone
  }, [at])
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  return (
    <nav ref={bar} className="ad-nav" aria-label="Stats">
      {PARTS.map(([id, label]) => <button key={id} aria-current={at === id ? 'true' : undefined} onClick={() => go(id)}>{label}{id === 'messages' && unread > 0 && <b aria-label={`${unread} new`}>{unread}</b>}</button>)}
    </nav>
  )
}

export default function Admin() {
  const [key, setKey] = useState(firstKey)
  const [input, setInput] = useState('')
  const [days, setDays] = useState(30)
  const [data, setData] = useState<Summary | null>(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [skip, setSkip] = useState(isSkipped)
  const [open, setOpen] = useState('')
  const name = usePageNames()
  const wanted = useRef(0)

  const lock = useCallback((why = '') => { sessionStorage.removeItem('adminKey'); setKey(''); setData(null); setError(why) }, [])
  const load = useCallback(async () => {
    if (!key) return
    const mine = ++wanted.current // a slow old answer must not replace a newer one
    try {
      const s = await getSummary(key, days)
      if (mine !== wanted.current) return
      if (!s) return lock('That key was not accepted.')
      setData(s); setError('')
      if (!skipWasChosen()) { setSkipped(true); setSkip(true) }
    } catch { if (mine === wanted.current) setError('The server did not answer. Trying again in a minute.') }
  }, [key, days, lock])

  useEffect(() => {
    document.title = 'Stats | Portfolio'
    load()
    const t = setInterval(() => { if (!document.hidden) load() }, 60_000)
    return () => clearInterval(t)
  }, [load])

  // Pasting a private link into a tab that already shows this page changes only the # part, without a reload.
  useEffect(() => {
    const pasted = () => { if (location.hash.startsWith('#key=')) { setData(null); setError(''); setKey(firstKey()) } }
    addEventListener('hashchange', pasted)
    return () => removeEventListener('hashchange', pasted)
  }, [])

  const login = (e: FormEvent) => { e.preventDefault(); sessionStorage.setItem('adminKey', input.trim()); setKey(input.trim()); setInput('') }
  const mark = async (id: number, status: string) => { await setMessageStatus(key, id, status); load() }
  const say = (text: string) => { setNote(text); setTimeout(() => setNote(''), 4000) }
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(`${location.origin}/admin#key=${key}`); say('Link copied. Anyone who has it can see this page.') } catch { say('The browser did not allow copying.') }
  }
  const save = () => downloadCsv(key, days).catch(() => say('The download did not work. Please try again.'))

  if (!key || !data) return (
    <main className="article">
      <h1>Website stats</h1>
      {key && !error ? <p>Loading…</p> : (
        <form className="cf ad-login" onSubmit={login}>
          <label>Admin key<input type="password" required autoFocus value={input} onChange={e => setInput(e.target.value)} /></label>
          {error && <p className="cf-error" role="alert">{error}</p>}
          <div className="cf-foot"><button className="button primary">Open</button></div>
        </form>
      )}
    </main>
  )

  const t = data.totals, p = data.previous, before = days === 1 ? 'Yesterday' : `Previous ${days} days`
  const change = (now: number, old?: number) => old === undefined ? '' : `${before}: ${old.toLocaleString('en-IN')}`
  const tiles: [string, string, string][] = [
    ['Visitors', t.visitors.toLocaleString('en-IN'), change(t.visitors, p?.visitors)],
    ['Visits', t.visits.toLocaleString('en-IN'), change(t.visits, p?.visits)],
    ['Page views', t.views.toLocaleString('en-IN'), change(t.views, p?.views)],
    ['Average visit', t.seconds === null ? '–' : duration(t.seconds), t.seconds === null ? 'Nothing recorded yet' : p?.seconds != null ? `${before}: ${duration(p.seconds)}` : ''],
    ['Total reading time', duration(data.sections.reduce((a, x) => a + x.total_seconds, 0)), 'All pages together'],
    ['Saw only one page', t.one_page === null ? '–' : `${t.one_page}%`, p?.one_page != null ? `${before}: ${p.one_page}%` : 'of visits'],
  ]
  const every = data.per_hour.map((v, h) => ({ label: String(h), tick: h % 6 === 0 ? hourName(h) : '', value: v, tip: <>{hourName(h)} to {hourName((h + 1) % 24)}<br />{plural(v, 'view')}</> }))

  return (
    <main className="article ad">
      <h1>Website stats</h1>
      <p className={`ad-live ${data.now.people ? 'on' : ''}`}><i /><span>{data.now.people ? <><strong>{plural(data.now.people, 'person', 'people')} on the site now</strong>, reading {data.now.pages.slice(0, 3).map(name).join(', ')}</> : 'Nobody on the site right now'}</span></p>
      <div className="ad-tools">
        {RANGES.map(([d, name]) => <button key={d} className={`button ${d === days ? 'primary' : ''}`} aria-pressed={d === days} onClick={() => setDays(d)}>{name}</button>)}
        <span className="gap" />
        <button className="button" onClick={copyLink}>Copy private link</button>
        <button className="button" onClick={save}>Download CSV</button>
        <button className="button" onClick={() => lock()}>Lock</button>
      </div>
      <p role="status" className="small">{note || error}</p>

      <AdminNav unread={t.messages_new} />

      <dl id="overview" className="ad-tiles">{tiles.map(([label, n, sub]) => <div key={label}><dt>{label}</dt><dd>{n}</dd><dd>{sub}</dd></div>)}</dl>

      <Days data={data} />

      <div id="sections"><Sections rows={data.sections} open={setOpen} /></div>
      <div id="pages"><Pages rows={data.pages} name={name} open={setOpen} /></div>
      {open && <PageWindow adminKey={key} path={open} days={days} name={name} country={country} close={() => setOpen('')} chart={rows => <DayChart rows={rows} metric="views" />} />}

      <div id="audience" className="ad-grid">
        <Bars title="Digest stories people read" note="Stayed at least 12 seconds on the story. Recorded since the evening of 28 December 2026." rows={data.stories} empty="Nothing recorded yet." />
        <Bars title="Where they came from" rows={data.sources} empty="No visits in this period." />
        <Bars title="Countries" note="Worked out from the visitor’s time zone, recorded since 28 December 2026." rows={data.countries} name={country} empty="Nothing recorded yet." />
        <section className="ad-card">
          <h2>What they clicked</h2>
          <p className="note">Outside links, downloads and Lab pieces.</p>
          {data.clicks.length === 0 && <p className="small">Nothing recorded yet.</p>}
          {data.clicks.map(c => <div key={c.name + c.label} className="ad-bar"><i style={{ width: `${(c.views / data.clicks[0].views) * 100}%` }} /><span title={c.label}>{CLICK[c.name] ?? c.name} {c.label}</span><span>{c.views}</span></div>)}
        </section>
        <section className="ad-card">
          <h2>Time of day</h2>
          <p className="note">Page views by hour, Indian time.</p>
          <Columns cols={every} />
        </section>
        <Bars title="Devices" rows={data.devices} empty="Nothing yet." />
        <Bars title="Browsers" rows={data.browsers} empty="Nothing yet." />
      </div>

      <section id="visits" className="ad-card">
        <h2>Latest visits</h2>
        <p className="note">Each entry is one visit, page by page. Nobody is identified by name or address.</p>
        {data.visits.map((v, i) => (
          <article key={v.at + i} className="ad-visit">
            <p className="who"><strong>{v.live ? 'On the site now' : when(v.at)}</strong><span>{v.country ? country(v.country) : 'Country not recorded'}</span><span>{[v.device, v.os, v.browser].filter(Boolean).join(', ')}</span><span>From: {v.from}</span>{v.seconds !== null && <span>{duration(v.seconds)}</span>}</p>
            <p className="trail">{v.pages.map((g, j) => <span key={j}>{j > 0 && ' → '}<button className="ad-page" title={g.path} onClick={() => setOpen(g.path)}>{name(g.path)}</button>{g.seconds !== null && <small> ({duration(g.seconds)})</small>}</span>)}</p>
            {v.events.length > 0 && <p className="did">{v.events.map(e => `${CLICK[e.name] ?? e.name} ${e.label}`).join('. ')}</p>}
          </article>
        ))}
        {data.visits.length === 0 && <p className="small">No visits in this period.</p>}
      </section>

      <section id="messages" className="ad-card">
        <h2>Messages ({t.messages})</h2>
        {data.messages.length === 0 && <p className="small">No messages yet.</p>}
        {data.messages.map(m => (
          <article key={m.id} className={`ad-msg ${m.status}`}>
            <header>
              <strong>{m.name}</strong> <a href={`mailto:${m.email}`}>{m.email}</a>
              <span className="chip">{topics.find(x => x.id === m.topic)?.label ?? m.topic}</span>
              <span className="small">{when(m.at)} {m.page && `from ${m.page}`}</span>
            </header>
            <p>{m.message}</p>
            <div className="ad-tools">
              {(['new', 'read', 'replied'] as const).map(s => <button key={s} className={`button ${m.status === s ? 'primary' : ''}`} aria-pressed={m.status === s} onClick={() => mark(m.id, s)}>{{ new: 'New', read: 'Read', replied: 'Replied' }[s]}</button>)}
            </div>
          </article>
        ))}
      </section>

      <label className="ad-skip"><input type="checkbox" checked={skip} onChange={e => { setSkipped(e.target.checked); setSkip(e.target.checked) }} /> Don’t count my own visits from this browser</label>
      <p className="small">A visitor is counted once a day, so someone who returns on three days counts as three. {t.views_all_time.toLocaleString('en-IN')} page views since {data.since ? when(data.since).split(',')[0] : 'the start'}.{data.truncated && ' This period is very busy, so only its newest 1,00,000 views are included.'}</p>
    </main>
  )
}
