import { useEffect, useState, type CSSProperties, type SyntheticEvent } from 'react'
import { Link, useParams } from 'react-router'
import subjects from '../content/bits.json'
import NotFound from './NotFound'

// BITS MTech study videos: /bits is the whole folder, /bits/<subject> one course.
// The videos and interactive pages live in public/bits-files (not in git). bits.json is written by
// study-films/tools/web.py in the ai-ml repo.
type Subject = (typeof subjects)[number]

const minutes = (s: Subject) => Math.round(s.sessions.reduce((n, x) => n + x.seconds, 0) / 60)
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
        <h1>BITS MTech, one minute a session</h1>
        <p>Every session explained with animation and voice. Watch on your phone, or open the interactive version to move the sliders and try the quiz.</p>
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
      {s.sessions.map(x => (
        <article key={x.id} id={x.id} className="bits-session" style={{ '--sa': x.accent, '--sb': x.bg, '--si': x.ink } as CSSProperties}>
          <video controls playsInline preload="none" poster={x.poster} src={x.video} onPlay={pauseOthers} aria-label={`Session ${x.n}: ${x.title}`} />
          <div>
            <p className="bits-num">Session {x.n} · {clock(x.seconds)}</p>
            <h2>{x.title}</h2>
            <p className="bits-topic">{x.topic}</p>
            <p className="bits-actions">
              <a className="button primary" href={x.page}>Interactive version</a>
              <a className="button" href={x.video} download={`${s.slug}-${x.id}.mp4`}>Download</a>
              <Share path={`/bits/${s.slug}/#${x.id}`} title={`${s.name}, session ${x.n}: ${x.title}`} label="Share" />
            </p>
          </div>
        </article>
      ))}
      {note}
    </main>
  )
}
