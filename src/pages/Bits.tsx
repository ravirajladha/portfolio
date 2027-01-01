import { useEffect, useRef, useState, type CSSProperties, type SyntheticEvent } from 'react'
import { Link, useParams } from 'react-router'
import subjects from '../content/bits.json'
import NotFound from './NotFound'

// BITS MTech study videos: /bits is the whole folder, /bits/<subject> one course.
// The videos and interactive pages live in public/bits-files (not in git). bits.json is written by
// study-films/tools/web.py in the ai-ml repo. Videos are for watching here, not for download: the player hides
// its download option and nginx serves .mp4/.mp3 only to a player on this site (docs/bits-media.nginx.conf).
type Subject = (typeof subjects)[number]
type Film = { video: string; poster: string; page: string; seconds: number }
// a session has a one-minute recap and, once built, a full lesson with chapters and a solve page
type Session = Film & {
  n: number; id: string; title: string; topic: string; bg: string; ink: string; accent: string
  lesson?: Film & { chapters: { title: string; at: number }[] }
  solve?: string
}

const sessionsOf = (s: Subject) => s.sessions as unknown as Session[]
const minutes = (s: Subject) => Math.round(sessionsOf(s).reduce((n, x) => n + (x.lesson ?? x).seconds, 0) / 60)
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

function Share({ path, title, label }: { path: string; title: string; label: string }) {
  const [copied, setCopied] = useState(false)
  async function share() {
    const url = location.origin + path
    try {
      if (navigator.share) await navigator.share({ title, url })
      else {
        await navigator.clipboard.writeText(url)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      }
    } catch { /* the share sheet was closed */ }
  }
  return <button type="button" className="button" onClick={share}>{copied ? 'Link copied' : label}</button>
}

const note = <p className="bits-note">Unofficial study aids made from course notes. Not affiliated with or endorsed by BITS Pilani. Check them against your own slides.</p>

export function BitsHome() {
  useEffect(() => { document.title = 'BITS MTech study videos | Ravi Raj Ladha' }, [])
  return (
    <main className="bits">
      <header className="bits-head">
        <h1>BITS MTech, session by session</h1>
        <p>Each session explained with animation and voice, chapter by chapter, with a one-minute recap. Then solve the numericals step by step on your phone.</p>
        <Share path="/bits/" title="BITS MTech study videos" label="Share this whole folder" />
      </header>
      <ul className="bits-subjects">
        {subjects.map(s => (
          <li key={s.slug}>
            <Link to={`/bits/${s.slug}`}>
              <span className="bits-mosaic" aria-hidden="true">{[0, 2, 4, 6].map(i => s.sessions[i] && <img key={i} src={s.sessions[i].poster} alt="" width={640} height={360} loading="lazy" />)}</span>
              <h2>{s.name}</h2>
              <p>{s.code} · {s.sessions.length} videos · about {minutes(s)} minutes</p>
            </Link>
            <Share path={`/bits/${s.slug}/`} title={`${s.name}: study videos`} label="Share this subject" />
          </li>
        ))}
      </ul>
      {note}
    </main>
  )
}

// only one video makes sound at a time
function pauseOthers(e: SyntheticEvent<HTMLVideoElement>) {
  document.querySelectorAll<HTMLVideoElement>('.bits video').forEach(v => { if (v !== e.currentTarget) v.pause() })
}

function SessionCard({ s, x }: { s: Subject; x: Session }) {
  const video = useRef<HTMLVideoElement>(null)
  const [full, setFull] = useState(Boolean(x.lesson))
  const film: Film = full && x.lesson ? x.lesson : x

  // jumping to a chapter has to wait for the video's length to be known
  function jump(at: number) {
    const v = video.current
    if (!v) return
    const go = () => { v.currentTime = at; void v.play() }
    if (v.readyState) go()
    else {
      v.addEventListener('loadedmetadata', go, { once: true })
      v.load()
    }
    v.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  return (
    <article id={x.id} className="bits-session" style={{ '--sa': x.accent, '--sb': x.bg, '--si': x.ink } as CSSProperties}>
      <video key={film.video} ref={video} controls controlsList="nodownload" onContextMenu={e => e.preventDefault()} playsInline preload="none" poster={film.poster} src={film.video} onPlay={pauseOthers} aria-label={`Session ${x.n}: ${x.title}`} />
      <div>
        {x.lesson && (
          <div className="bits-switch" role="group" aria-label="Which video">
            <button type="button" aria-pressed={full} onClick={() => setFull(true)}>Full lesson · {clock(x.lesson.seconds)}</button>
            <button type="button" aria-pressed={!full} onClick={() => setFull(false)}>Quick recap · {clock(x.seconds)}</button>
          </div>
        )}
        <p className="bits-num">Session {x.n}{x.lesson ? '' : ` · ${clock(x.seconds)}`}</p>
        <h2>{x.title}</h2>
        <p className="bits-topic">{x.topic}</p>
        {full && x.lesson && (
          <ol className="bits-chapters">
            {x.lesson.chapters.map(c => (
              <li key={c.title}><button type="button" onClick={() => jump(c.at)}><time>{clock(c.at)}</time>{c.title}</button></li>
            ))}
          </ol>
        )}
        <p className="bits-actions">
          {x.solve && <a className="button primary" href={x.solve}>Solve numericals</a>}
          <a className={x.solve ? 'button' : 'button primary'} href={film.page}>Interactive version</a>
          <Share path={`/bits/${s.slug}/#${x.id}`} title={`${s.name}, session ${x.n}: ${x.title}`} label="Share" />
        </p>
      </div>
    </article>
  )
}

export function BitsSubject() {
  const { subject } = useParams()
  const s = subjects.find(x => x.slug === subject)
  useEffect(() => { if (s) document.title = `${s.name}: study videos | Ravi Raj Ladha` }, [s])
  if (!s) return <NotFound />
  return (
    <main className="bits">
      <header className="bits-head">
        <p><Link to="/bits">← BITS MTech</Link></p>
        <h1>{s.name}</h1>
        <p>{s.code} · {s.sessions.length} videos · about {minutes(s)} minutes</p>
        <Share path={`/bits/${s.slug}/`} title={`${s.name}: study videos`} label="Share this subject" />
        <nav className="bits-jump" aria-label="Sessions">
          {s.sessions.map(x => <a key={x.id} href={`#${x.id}`} title={x.topic}>{x.n}</a>)}
        </nav>
      </header>
      {sessionsOf(s).map(x => <SessionCard key={x.id} s={s} x={x} />)}
      {note}
    </main>
  )
}
