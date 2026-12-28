import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { posts, formatDate } from '../lib/posts'
import { Reveal, WordsIn } from '../components/Motion'

const ALL = 'All'

export default function Blog() {
  useEffect(() => { document.title = 'Writing | Ravi Raj Ladha' }, [])
  const [params, setParams] = useSearchParams()
  const tags = [ALL, ...new Set(posts.map(p => p.tag))]
  const [active, setActive] = useState(params.get('tag') ?? ALL)
  const pick = (t: string) => { setActive(t); setParams(t === ALL ? {} : { tag: t }, { replace: true }) }

  const shown = posts.filter(p => active === ALL || p.tag === active)

  return (
    <main className="article">
      <Reveal><p className="preprint">Writing · giving back what I learn</p></Reveal>
      <WordsIn text="Notes from the production floor" />
      <Reveal><p>Practical posts on backend engineering and applied AI. Each one solves a real problem I've faced and includes code you can run. One new post a month.</p></Reveal>

      <Reveal>
        <Link className="lld-series learn-promo" to="/daily/">
          <p className="mono small lld-kicker">Daily</p>
          <h2>Daily engineering digest</h2>
          <p className="muted">The day's most useful engineering reads, each explained with a diagram, an interview question and something to try.</p>
          <span className="post-more">Read the latest digest →</span>
        </Link>
      </Reveal>

      <Reveal>
        <Link className="lld-series learn-promo" to="/learn">
          <p className="mono small lld-kicker">Learn</p>
          <h2>Study tracks: low-level and high-level design</h2>
          <p className="muted">My design notes in order: OOP and SOLID, design patterns, building blocks of large systems, AI systems and classic interview problems.</p>
          <span className="post-more">Open the tracks →</span>
        </Link>
      </Reveal>

      <div className="chips blog-filter" role="tablist" aria-label="Filter posts by category">
        {tags.map(t => (
          <button key={t} role="tab" aria-selected={active === t} className={`chip${active === t ? ' chip-on' : ''}`} onClick={() => pick(t)}>{t}</button>
        ))}
      </div>

      <div className="post-list">
        {shown.map((p, i) => (
          <Reveal key={p.slug} delay={i * 0.08}>
            <Link className="post-row" to={`/blog/${p.slug}`}>
              <span className="mono small">{formatDate(p.date)} · {p.tag}{p.part ? ` · Part ${p.part}` : ''} · {p.minutes} min</span>
              <strong>{p.title}</strong>
              <span className="muted">{p.summary}</span>
            </Link>
          </Reveal>
        ))}
      </div>
    </main>
  )
}
