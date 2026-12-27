import { useEffect, useRef } from 'react'
import { Link, useParams } from 'react-router'
import { pieces, type Piece } from '../lib/lab'
import { formatDate } from '../lib/posts'
import { Reveal } from '../components/Motion'
import NotFound from './NotFound'

export function LabCards({ items }: { items: Piece[] }) {
  return (
    <div className="lab-grid">
      {items.map((p, i) => (
        <Reveal key={p.slug} delay={i * 0.06}>
          <Link className="lab-card" to={`/lab/${p.slug}`}>
            <img src={p.poster} alt="" width={1200} height={750} loading="lazy" />
            <h3>{p.title}</h3>
            <p>{p.tagline}</p>
          </Link>
        </Reveal>
      ))}
    </div>
  )
}

export function LabHome() {
  const frame = useRef<HTMLIFrameElement>(null)
  useEffect(() => { document.title = 'Lab | Ravi Raj Ladha' }, [])

  // The hero is the real stained glass studio in embed mode. The page only tells it the time of day:
  // from the mouse as it crosses the hero, or from the scroll position.
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const sun = (hour: number) => frame.current?.contentWindow?.postMessage({ hour }, location.origin)
    const onScroll = () => { if (scrollY < innerHeight) sun(10 + (scrollY / innerHeight) * 5) }
    const onMove = (e: PointerEvent) => { if (e.pointerType === 'mouse' && scrollY < innerHeight / 2) sun(9 + (1 - e.clientX / innerWidth) * 6) }
    addEventListener('scroll', onScroll, { passive: true })
    addEventListener('pointermove', onMove, { passive: true })
    return () => { removeEventListener('scroll', onScroll); removeEventListener('pointermove', onMove) }
  }, [])

  return (
    <main className="lab">
      <section className="lab-hero" data-band="dark" data-tone="amber">
        <iframe ref={frame} src="/lab-files/stained-glass.html?embed&start=Hills&hour=10&side=0.2" title="A stained glass window with sunlight falling through it" tabIndex={-1} />
        <div className="lab-hero-text">
          <h1>The lab</h1>
          <p>Small things made for the pleasure of making them. Each one runs in your browser, and each one has an idea inside worth stealing.</p>
          <Link className="button primary" to="/lab/stained-glass">Draw your own window</Link>
        </div>
      </section>
      <LabCards items={pieces} />
    </main>
  )
}

export function LabPiece() {
  const { slug } = useParams()
  const piece = pieces.find(p => p.slug === slug)
  useEffect(() => { if (piece) document.title = piece.seoTitle ?? `${piece.title} | Ravi Raj Ladha` }, [piece])
  if (!piece) return <NotFound />
  return (
    <main className="lab lab-piece">
      <header>
        <p><Link to="/lab">← The lab</Link></p>
        <h1>{piece.title}</h1>
        <p>{piece.tagline}</p>
      </header>
      <iframe className="lab-frame" src={piece.file} title={piece.title} />
      <div className="lab-notes">
        <div>
          <p className="lab-try">{piece.try}</p>
          <p><a className="button" href={piece.file} target="_blank" rel="noopener">Open full screen ↗</a></p>
          <p className="muted small">{formatDate(piece.date)}<br />{piece.tech.join(', ')}</p>
        </div>
        <div>
          <h2>How it works</h2>
          {piece.how.map(t => <p key={t}>{t}</p>)}
        </div>
      </div>
    </main>
  )
}
