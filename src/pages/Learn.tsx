import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { tracks, findTrack, readDone, writeDone } from '../lib/learn'
import { Reveal, WordsIn } from '../components/Motion'
import NotFound from './NotFound'

function useDone() {
  const [done, setDone] = useState<Set<string>>(() => readDone())
  const toggle = (path: string) => setDone(prev => {
    const next = new Set(prev)
    if (next.has(path)) next.delete(path); else next.add(path)
    writeDone(next)
    return next
  })
  return { done, toggle }
}

function Progress({ done, total }: { done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0
  return (
    <div className="learn-progress" aria-label={`${done} of ${total} lessons done`}>
      <div className="learn-bar"><span style={{ width: `${pct}%` }} /></div>
      <span className="mono small">{done}/{total} done · {pct}%</span>
    </div>
  )
}

// /learn: every track
export function LearnHome() {
  useEffect(() => { document.title = 'Learn | Ravi Raj Ladha' }, [])
  const { done } = useDone()
  return (
    <main className="article">
      <Reveal><p className="preprint">Learn · free, for students and for me</p></Reveal>
      <WordsIn text="Courses I'm building as I learn" />
      <Reveal><p>Short lessons with runnable code, written in plain words with everyday examples. Each one ends with an interview answer. Your progress is saved in this browser, so you can pick up where you stopped, at home or at the office.</p></Reveal>
      <div className="learn-tracks">
        {tracks.map((t, i) => {
          const n = t.lessons.filter(l => done.has(l.path)).length
          const body = (
            <>
              <span className="mono small">{t.status === 'soon' ? 'Coming soon' : `${t.categories.length} sections · ${t.lessons.length} lessons`}</span>
              <strong>{t.title}</strong>
              <span className="muted">{t.summary}</span>
              {t.status === 'live' && <Progress done={n} total={t.lessons.length} />}
            </>
          )
          return (
            <Reveal key={t.slug} delay={i * 0.08}>
              {t.status === 'live'
                ? <Link className="learn-track" to={`/learn/${t.slug}`}>{body}</Link>
                : <div className="learn-track learn-soon">{body}</div>}
            </Reveal>
          )
        })}
      </div>
    </main>
  )
}

// /learn/:track: the curriculum, section by section
export function TrackPage() {
  const { track: slug } = useParams()
  const track = findTrack(slug)
  const { done, toggle } = useDone()
  useEffect(() => { if (track) document.title = `${track.title} | Learn` }, [track])
  if (!track || track.status !== 'live') return <NotFound />
  const next = track.lessons.find(l => !done.has(l.path))
  const n = track.lessons.filter(l => done.has(l.path)).length

  return (
    <main className="article">
      <p className="back"><Link to="/learn">← All courses</Link></p>
      <WordsIn text={track.title} />
      <Reveal><p>{track.summary}</p></Reveal>
      <Progress done={n} total={track.lessons.length} />
      {next && <p><Link className="learn-next" to={next.path}>{n ? 'Continue' : 'Start'}: {next.title} →</Link></p>}
      {track.categories.map((c, ci) => (
        <Reveal key={c.slug}>
          <section className="learn-section">
            <p className="mono small lld-kicker">Section {ci + 1}</p>
            <h2>{c.title}</h2>
            {c.summary && <p className="muted">{c.summary}</p>}
            <ol className="learn-lessons">
              {c.lessons.map((l, li) => (
                <li key={l.slug} className={done.has(l.path) ? 'is-done' : ''}>
                  <button className="learn-check" aria-label={done.has(l.path) ? 'Mark as not done' : 'Mark as done'} aria-pressed={done.has(l.path)} onClick={() => toggle(l.path)}>{done.has(l.path) ? '✓' : ''}</button>
                  <Link to={l.path}>
                    <span className="mono small">{ci + 1}.{li + 1} · {l.level} · {l.minutes} min</span>
                    <strong>{l.title}</strong>
                    <span className="muted">{l.summary}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        </Reveal>
      ))}
    </main>
  )
}

// /learn/:track/:category/:lesson
export function LessonPage() {
  const { track: t, category, lesson: slug } = useParams()
  const track = findTrack(t)
  const { done, toggle } = useDone()
  const i = track ? track.lessons.findIndex(l => l.category === category && l.slug === slug) : -1
  const lesson = track && i >= 0 ? track.lessons[i] : undefined
  useEffect(() => { if (lesson) { document.title = `${lesson.title} | ${track!.title}`; window.scrollTo(0, 0) } }, [lesson, track])
  if (!track || !lesson) return <NotFound />
  const cat = track.categories.find(c => c.slug === lesson.category)!
  const prev = track.lessons[i - 1]
  const next = track.lessons[i + 1]
  const isDone = done.has(lesson.path)

  return (
    <main className="article">
      <p className="back"><Link to={`/learn/${track.slug}`}>← {track.title}</Link></p>
      <p className="mono small lld-kicker">{cat.title} · lesson {i + 1} of {track.lessons.length}</p>
      <WordsIn text={lesson.title} />
      <p className="meta">{lesson.level} · {lesson.minutes} min read</p>
      <Reveal className="prose">
        <Markdown remarkPlugins={[remarkGfm]}>{lesson.body}</Markdown>
      </Reveal>
      <p><button className={`chip learn-done-btn${isDone ? ' chip-on' : ''}`} onClick={() => toggle(lesson.path)}>{isDone ? '✓ Done' : 'Mark as done'}</button></p>
      <hr />
      <nav className="learn-pager">
        {prev ? <Link to={prev.path}><span className="mono small">← Previous</span><strong>{prev.title}</strong></Link> : <span />}
        {next ? <Link to={next.path} className="right"><span className="mono small">Next →</span><strong>{next.title}</strong></Link> : <Link to={`/learn/${track.slug}`} className="right"><span className="mono small">Finished</span><strong>Back to the course</strong></Link>}
      </nav>
    </main>
  )
}
