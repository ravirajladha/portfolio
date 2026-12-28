import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getPage, type PageDetail, type PageRow, type Reading, type SectionRow } from '../lib/api'
import { loadDays } from '../lib/digest'
import { pieces } from '../lib/lab'
import { tracks } from '../lib/learn'
import { posts } from '../lib/posts'

// The "which page, how long" part of /admin: sections, a table of every page, and a detail window for one page.

const SECTIONS: Record<string, string> = { '/': 'Home', '/daily': 'Daily digest', '/blog': 'Blog', '/learn': 'Learn', '/lab': 'Lab', '/projects': 'Projects', '/epoch': 'Epoch', '/formsdone': 'FormsDone' }
export const sectionOf = (path: string) => '/' + path.split('/')[1]
export const duration = (s: number | null) => s === null ? 'no data' : s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ''}`.trim() : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`
const dash = (v: number | null, unit: 'time' | '%') => v === null ? '–' : unit === '%' ? `${v}%` : duration(v)

/** Turns an address into the page's own title. */
export function usePageNames() {
  const [days, setDays] = useState<[string, string][]>([])
  useEffect(() => { loadDays().then(d => setDays(d.map(x => [`/daily/${x.date}`, x.title]))) }, [])
  return useMemo(() => {
    const names = new Map<string, string>([
      ['/', 'Home'], ['/daily', 'Daily digest: all days'], ['/blog', 'Blog: all posts'], ['/learn', 'Learn: all tracks'], ['/lab', 'Lab: all pieces'], ['/projects', 'Projects'], ['/epoch', 'Epoch'], ['/formsdone', 'FormsDone'],
      ...posts.map(p => [`/blog/${p.slug}`, p.title] as [string, string]), ...pieces.map(p => [`/lab/${p.slug}`, p.title] as [string, string]),
      ...tracks.flatMap(t => [[`/learn/${t.slug}`, t.title], ...t.lessons.map(l => [l.path, l.title])] as [string, string][]), ...days,
    ])
    return (path: string) => names.get(path) ?? path
  }, [days])
}

const share = (v: number, of: number) => <i style={{ width: `${of ? (v / of) * 100 : 0}%` }} aria-hidden="true" />

export function Sections({ rows, open }: { rows: SectionRow[]; open: (path: string) => void }) {
  const most = Math.max(1, ...rows.map(r => r.total_seconds)), all = rows.reduce((a, r) => a + r.total_seconds, 0)
  return (
    <section className="ad-card">
      <h2>Sections</h2>
      <p className="note">Which part of the site holds attention. The bar is the total time people spent there. Select a section for details.</p>
      <div className="ad-sections">
        {rows.map(r => (
          <button key={r.key} onClick={() => open(r.key === '/' ? '/' : `${r.key}/*`)}>
            <strong>{SECTIONS[r.key] ?? r.key}</strong>
            <span className="track">{share(r.total_seconds, most)}</span>
            <span className="big">{duration(r.total_seconds)}{all > 0 && <small> {Math.round((r.total_seconds / all) * 100)}% of all reading</small>}</span>
            <span className="sub">{r.visitors} {r.visitors === 1 ? 'visitor' : 'visitors'}, {r.views} {r.views === 1 ? 'view' : 'views'}, {dash(r.seconds, 'time')} per view{r.read !== null && `, ${r.read}% read`}</span>
          </button>
        ))}
      </div>
      {rows.length === 0 && <p className="small">No visits in this period.</p>}
    </section>
  )
}

type Key = 'views' | 'visitors' | 'entries' | 'seconds' | 'total_seconds' | 'scroll' | 'read'
const COLS: [Key, string, string][] = [
  ['views', 'Views', 'Times the page was opened'], ['visitors', 'Visitors', 'Different people'], ['seconds', 'Time per view', 'Average time the page was on screen'],
  ['total_seconds', 'Total time', 'All reading time added up'], ['read', 'Read', 'Stayed 30 seconds and saw at least half of the page'], ['scroll', 'Scrolled', 'How far down people got, on average'], ['entries', 'Arrived here', 'Visits that started on this page'],
]

export function Pages({ rows, name, open }: { rows: PageRow[]; name: (p: string) => string; open: (path: string) => void }) {
  const [sort, setSort] = useState<{ by: Key; down: boolean }>({ by: 'views', down: true })
  const [section, setSection] = useState(''), [q, setQ] = useState(''), [all, setAll] = useState(false)
  const sections = [...new Set(rows.map(r => sectionOf(r.key)))]
  const shown = rows.filter(r => (!section || sectionOf(r.key) === section) && `${name(r.key)} ${r.key} ${SECTIONS[sectionOf(r.key)] ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => ((b[sort.by] ?? -1) - (a[sort.by] ?? -1)) * (sort.down ? 1 : -1))
  const value = (r: PageRow, k: Key) => k === 'seconds' || k === 'total_seconds' ? dash(k === 'total_seconds' && r.seconds === null ? null : r[k], 'time') : k === 'read' || k === 'scroll' ? dash(r[k], '%') : r[k]
  return (
    <section className="ad-card">
      <h2>Pages</h2>
      <p className="note">Select a page to see its trend, how long people stayed, and where they came from and went next. Time is recorded since 28 December 2026.</p>
      <div className="ad-tools ad-filter">
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Find a page" aria-label="Find a page" />
        <select value={section} onChange={e => setSection(e.target.value)} aria-label="Section"><option value="">All sections</option>{sections.map(s => <option key={s} value={s}>{SECTIONS[s] ?? s}</option>)}</select>
      </div>
      <div className="ad-scroll"><table>
        <thead><tr><th>Page</th>{COLS.map(([k, label, tip]) => (
          <th key={k} aria-sort={sort.by === k ? (sort.down ? 'descending' : 'ascending') : undefined}><button title={tip} onClick={() => setSort(s => ({ by: k, down: s.by === k ? !s.down : true }))}>{label}{sort.by === k && (sort.down ? ' ↓' : ' ↑')}</button></th>
        ))}</tr></thead>
        <tbody>{shown.slice(0, all ? undefined : 20).map(r => (
          <tr key={r.key}>
            <td><button className="ad-page" title={r.key} onClick={() => open(r.key)}>{name(r.key)}</button></td>
            {COLS.map(([k]) => <td key={k}>{value(r, k)}{k === 'views' && r.before !== null && r.before !== r.views && <small className="was"> was {r.before}</small>}</td>)}
          </tr>
        ))}</tbody>
      </table></div>
      {shown.length === 0 && <p className="small">{rows.length ? 'No page matches.' : 'No visits in this period.'}</p>}
      {shown.length > 20 && <p><button className="button" onClick={() => setAll(a => !a)}>{all ? 'Show the first 20' : `Show all ${shown.length} pages`}</button></p>}
    </section>
  )
}

const TIMES = ['Under 10 s', '10 to 30 s', '30 to 60 s', '1 to 3 min', '3 to 10 min', 'Over 10 min']
const DEPTHS = ['Top quarter only', 'A quarter', 'Half', 'Three quarters', 'To the end']

function Spread({ title, labels, values }: { title: string; labels: string[]; values: number[] }) {
  const sum = values.reduce((a, b) => a + b, 0), max = Math.max(1, ...values)
  return <div><h3>{title}</h3>{sum === 0 ? <p className="small">Nothing recorded yet.</p> : values.map((v, i) => <div key={labels[i]} className="ad-bar">{share(v, max)}<span>{labels[i]}</span><span>{v}</span></div>)}</div>
}
function Counts({ title, rows, label = k => k }: { title: string; rows: { key: string; views: number }[]; label?: (k: string) => ReactNode }) {
  const max = Math.max(1, ...rows.map(r => r.views))
  return <div><h3>{title}</h3>{rows.length === 0 ? <p className="small">Nothing recorded yet.</p> : rows.map(r => <div key={r.key} className="ad-bar">{share(r.views, max)}<span>{label(r.key)}</span><span>{r.views}</span></div>)}</div>
}

export function PageWindow({ adminKey, path, days, name, country, chart, close }: {
  adminKey: string; path: string; days: number; name: (p: string) => string; country: (c: string) => string
  chart: (rows: PageDetail['per_day']) => ReactNode; close: () => void
}) {
  const box = useRef<HTMLDialogElement>(null)
  const [d, setD] = useState<PageDetail | null>(null), [error, setError] = useState('')
  useEffect(() => { if (!box.current?.open) box.current?.showModal() }, [])
  useEffect(() => {
    let live = true
    setD(null); setError('')
    getPage(adminKey, path, days).then(x => { if (live) setD(x) }).catch(() => { if (live) setError('The server did not answer. Close this and try again.') })
    return () => { live = false }
  }, [adminKey, path, days])
  const whole = path.endsWith('/*'), base = whole ? path.slice(0, -2) : path
  const tiles = (r: Omit<Reading, 'key'>): [string, string][] => [['Views', String(r.views)], ['Visitors', String(r.visitors)], ['Time per view', dash(r.seconds, 'time')], ['Total time', duration(r.total_seconds)], ['Read', dash(r.read, '%')], ['Scrolled', dash(r.scroll, '%')]]
  return (
    <dialog ref={box} className="ad-window" onClose={close} onClick={e => { if (e.target === box.current) box.current?.close() }} aria-labelledby="ad-window-title">
      <div>
        <header>
          <div><h2 id="ad-window-title">{whole ? SECTIONS[base] ?? base : name(path)}</h2><p className="note"><a href={base} target="_blank" rel="noopener">{base}</a>, {days === 1 ? 'today' : `last ${days} days`}</p></div>
          <button className="button" onClick={() => box.current?.close()}>Close</button>
        </header>
        {error && <p role="alert">{error}</p>}
        {!d && !error && <p>Loading…</p>}
        {d && <>
          <dl className="ad-tiles">{tiles(d).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {days > 1 && chart(d.per_day)}
          <div className="ad-details">
            <Spread title="How long they stayed" labels={TIMES} values={d.time_spread} />
            <Spread title="How far they scrolled" labels={DEPTHS} values={d.scroll_spread} />
            <Counts title="Page before this" rows={d.came_from} label={k => k === '(arrived here)' ? 'Started their visit here' : name(k)} />
            <Counts title="Page after this" rows={d.went_to} label={k => k === '(left the site)' ? 'Left the site' : name(k)} />
            <Counts title="How they found the site" rows={d.sources} />
            <Counts title="Countries" rows={d.countries} label={country} />
            {d.events.length > 0 && <Counts title="Stories read and links used" rows={d.events.map(e => ({ key: `${e.name === 'story' ? 'Read' : e.name === 'download' ? 'Downloaded' : 'Used'}: ${e.label}`, views: e.views }))} />}
          </div>
        </>}
      </div>
    </dialog>
  )
}
