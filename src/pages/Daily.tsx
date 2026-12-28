import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { cache, loadDays, loadDigest, type Day } from '../lib/digest'
import { formatDate } from '../lib/posts'
import { storyRead } from '../lib/track'
import { TAGS, longDate, renderDigest, type Digest } from '../digest/render'
import NotFound from './NotFound'
import '../digest/digest.css'
import '../daily.css'

const PAGE = 20

function useDays() {
  const [days, setDays] = useState<Day[] | undefined>(cache.days)
  useEffect(() => { if (!days) loadDays().then(setDays) }, [days])
  return days
}

export function LatestDigest({ day }: { day: Day }) {
  return (
    <Link className="daily-latest" to={`/daily/${day.date}/`}>
      <div>
        <p className="daily-when">{longDate(day.date)}</p>
        <h2>{day.title}</h2>
        <p>{day.summary}</p>
        <span className="button">Read the latest digest, {day.minutes} min</span>
      </div>
      <ol>{day.stories.map(s => <li key={s.id}>{s.title}</li>)}</ol>
    </Link>
  )
}

/** The block on the home page. */
export function HomeDaily() {
  const days = useDays()
  if (!days?.length) return null
  return (
    <div className="home-daily">
      <LatestDigest day={days[0]} />
      <ol className="daily-days">
        {days.slice(1, 4).map(d => (
          <li key={d.date}><time dateTime={d.date}>{formatDate(d.date)}</time><h3><Link to={`/daily/${d.date}/`}>{d.title}</Link></h3></li>
        ))}
      </ol>
      <p className="more"><Link className="button primary" to="/daily/">All daily digests →</Link></p>
    </div>
  )
}

export function DailyHome() {
  useEffect(() => { document.title = 'Daily engineering digest | Ravi Raj Ladha' }, [])
  const days = useDays()
  const [params, setParams] = useSearchParams()
  const [count, setCount] = useState(PAGE)
  const tag = params.get('topic') ?? '', q = params.get('q') ?? ''
  const set = (k: string, v: string) => setParams(p => { v ? p.set(k, v) : p.delete(k); return p }, { replace: true })

  const found = useMemo(() => {
    if (!days || (!tag && !q.trim())) return null
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    return days.flatMap(d => d.stories.filter(s => !s.before).map(s => ({ ...s, date: d.date })))
      .filter(s => (!tag || s.tags.includes(tag)) && words.every(w => `${s.title} ${s.source}`.toLowerCase().includes(w)))
  }, [days, tag, q])

  if (!days) return <main className="daily" aria-busy="true" />
  const [latest, ...older] = days

  return (
    <main className="daily">
      <header className="daily-head">
        <h1>Daily engineering digest</h1>
        <p>The day's most useful engineering reads, explained in plain words. Every story comes with a diagram, an interview question and something to try.</p>
      </header>

      {latest && <LatestDigest day={latest} />}

      <div className="daily-find">
        <input type="search" value={q} onChange={e => set('q', e.target.value)} placeholder="Search all stories" aria-label="Search all stories" />
        <div className="chips" role="group" aria-label="Filter by topic">
          {[['', 'All topics'], ...Object.entries(TAGS).filter(([id]) => days.some(d => d.stories.some(s => s.tags.includes(id))))].map(([id, name]) => (
            <button key={id} className={`chip${tag === id ? ' chip-on' : ''}`} aria-pressed={tag === id} onClick={() => set('topic', id)}>{name}</button>
          ))}
        </div>
      </div>

      {found ? (
        <section aria-live="polite">
          <p className="muted">{found.length === 0 ? 'No story matches. Try a shorter word or another topic.' : `${found.length} ${found.length === 1 ? 'story' : 'stories'}`}</p>
          <ul className="daily-found">
            {found.slice(0, 80).map(s => (
              <li key={s.date + s.id}><Link to={`/daily/${s.date}/#${s.id}`}>{s.title}</Link><span>{s.source}, {formatDate(s.date)}</span></li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          <ol className="daily-days">
            {older.slice(0, count).map(d => (
              <li key={d.date}>
                <time dateTime={d.date}><span>{longDate(d.date).split(', ')[0]}</span> <span>{formatDate(d.date)}</span></time>
                <div>
                  <h2><Link to={`/daily/${d.date}/`}>{d.title}</Link></h2>
                  <p>{d.summary}</p>
                </div>
              </li>
            ))}
          </ol>
          {older.length > count && <p><button className="button" onClick={() => setCount(c => c + PAGE)}>Show older digests</button></p>}
        </>
      )}
      <p className="daily-note">Prefer a feed reader? <a href="/daily/feed.xml">Subscribe by RSS</a>. The digest is put together with AI from the linked sources, so check the original before you rely on a detail.</p>
    </main>
  )
}

export function DailyDigest() {
  const { date = '' } = useParams()
  const [digest, setDigest] = useState<Digest | null | undefined>(cache.digests.get(date))
  const days = useDays()
  useEffect(() => {
    let live = true
    setDigest(cache.digests.get(date))
    loadDigest(date).then(d => { if (live) setDigest(d) })
    return () => { live = false }
  }, [date])
  useEffect(() => { if (digest) document.title = `${digest.title} | ${formatDate(digest.date)}` }, [digest])
  const html = useMemo(() => (digest?.date === date ? renderDigest(digest) : ''), [digest, date])

  // A link to one story (/daily/<date>/#<story>) can only scroll once the text is there.
  useEffect(() => {
    if (html && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView()
  }, [html])

  // Mark the story being read in the side list.
  useEffect(() => {
    if (!html) return
    const links = new Map([...document.querySelectorAll<HTMLAnchorElement>('.dg-toc a')].map(a => [a.hash.slice(1), a]))
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return
      links.forEach(a => a.removeAttribute('aria-current'))
      links.get(e.target.id)?.setAttribute('aria-current', 'true')
    }), { rootMargin: '-20% 0px -70% 0px' })
    links.forEach((_, id) => { const el = document.getElementById(id); if (el) io.observe(el) })
    return () => io.disconnect()
  }, [html])

  // For the private stats page: count a story once, after 12 seconds on it with the tab open.
  useEffect(() => {
    if (!html || !digest) return
    const spent = new Map<string, number>()
    let now = ''
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) now = e.target.id; else if (now === e.target.id) now = '' }), { rootMargin: '-45% 0px -45% 0px' })
    document.querySelectorAll('.dg-story').forEach(el => io.observe(el))
    const beat = setInterval(() => {
      if (!now || document.hidden) return
      spent.set(now, (spent.get(now) ?? 0) + 2)
      if (spent.get(now) === 12) storyRead(digest.items.find(it => it.id === now)?.title ?? now)
    }, 2000)
    return () => { io.disconnect(); clearInterval(beat) }
  }, [html, digest])

  if (digest === null) return <NotFound />
  if (!digest || digest.date !== date) return <main className="daily" aria-busy="true" />
  const at = days?.findIndex(d => d.date === date) ?? -1, newer = days?.[at - 1], older = at >= 0 ? days?.[at + 1] : undefined

  return (
    <main className="daily daily-page">
      <header className="daily-head">
        <p><Link to="/daily/">Daily digest</Link></p>
        <h1>{digest.title}</h1>
        <p>{digest.summary}</p>
        <p className="daily-meta">
          <time dateTime={date}>{longDate(date)}</time>
          <span>{digest.items.length} stories{days?.[at] ? `, ${days[at].minutes} min` : ''}</span>
          <a href={`/daily-files/${date}.pdf`} download={`engineering-digest-${date}.pdf`}>Download PDF</a>
        </p>
      </header>
      <div className="dg" dangerouslySetInnerHTML={{ __html: html }} />
      <footer className="daily-end">
        <p className="daily-note">Put together with AI from the linked sources. Numbers are as each source reports them. Found a mistake? <Link to="/#contact">Tell me</Link>.</p>
        <nav aria-label="More digests">
          {older && <Link to={`/daily/${older.date}/`} rel="prev"><span>{formatDate(older.date)}</span>{older.title}</Link>}
          {newer && <Link to={`/daily/${newer.date}/`} rel="next"><span>{formatDate(newer.date)}</span>{newer.title}</Link>}
        </nav>
      </footer>
    </main>
  )
}
