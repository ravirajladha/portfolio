// Puts paper animations into a Markdown post. In src/content/blog/<slug>.md write
//
//   ```presentation
//   ```                     -> the full animated presentation from src/papers/<slug>.tsx
//
//   ```figure
//   attention-weights
//   ```                     -> one named figure from that module's `figures`
//
// Paper modules are loaded on demand, so a post only downloads its own animations.
import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import Presentation from './Presentation'
import type { Figure, PaperModule } from './kit'
import videos from '../../papers/videos.json'

const modules = import.meta.glob('../../papers/*.tsx') as Record<string, () => Promise<PaperModule>>
const cache = new Map<string, Promise<PaperModule>>()

function usePaper(slug: string) {
  const [mod, setMod] = useState<PaperModule | null>(null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    const load = modules[`../../papers/${slug}.tsx`]
    if (!load) { setMissing(true); return }
    if (!cache.has(slug)) cache.set(slug, load())
    let live = true
    cache.get(slug)!.then(m => { if (live) setMod(m) })
    return () => { live = false }
  }, [slug])
  return { mod, missing }
}

export default function Embed({ slug, kind, name }: { slug: string; kind: 'presentation' | 'figure'; name?: string }) {
  const { mod, missing } = usePaper(slug)
  if (missing) return <p className="muted">[animation not found: {slug}]</p>
  if (!mod) return <div className={kind === 'presentation' ? 'pv pv-loading' : 'pf pf-loading'} />
  if (kind === 'presentation') return <Presentation deck={mod.deck} video={(videos as string[]).includes(slug) ? `/videos/${slug}.webm` : undefined} />
  const fig = name ? mod.figures[name] : undefined
  if (!fig) return <p className="muted">[figure not found: {name}]</p>
  return <PaperFigure fig={fig} />
}

/** A loop figure replays while visible. Pause/replay and a scrubber sit under it. */
function PaperFigure({ fig }: { fig: Figure }) {
  if ('Component' in fig) {
    const C = fig.Component
    return <figure className="pf"><C /><figcaption>{fig.caption}</figcaption></figure>
  }
  return <LoopFigure fig={fig} />
}

function LoopFigure({ fig }: { fig: Extract<Figure, { ms: number }> }) {
  const frozen = new URLSearchParams(window.location.search).get('figp')
  const reduce = useReducedMotion()
  const ref = useRef<HTMLElement>(null)
  const [t, setT] = useState(frozen ? Number(frozen) * fig.ms : 0)
  const [visible, setVisible] = useState(false)
  const [paused, setPaused] = useState(!!frozen || !!reduce)
  const tRef = useRef(t); tRef.current = t
  const hold = 1400 // rest on the finished frame before looping

  useEffect(() => {
    const el = ref.current; if (!el) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.35 })
    io.observe(el); return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!visible || paused) return
    let last = performance.now(), raf = 0
    const tick = (now: number) => {
      const next = tRef.current + (now - last); last = now
      setT(next > fig.ms + hold ? 0 : next)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [visible, paused, fig.ms])

  const p = reduce && !frozen ? 1 : Math.min(1, t / fig.ms)
  const View = fig.View
  return (
    <figure className="pf" ref={ref}>
      <svg viewBox={`0 0 960 ${fig.h ?? 420}`} role="img" aria-label={fig.caption} onClick={() => setPaused(v => !v)}>
        <View p={p} />
      </svg>
      <div className="pf-ctl">
        <button type="button" onClick={() => setPaused(v => !v)} aria-label={paused ? 'Play' : 'Pause'}>{paused ? '▶' : '❚❚'}</button>
        <button type="button" onClick={() => { setT(0); setPaused(false) }} aria-label="Replay">↺</button>
        <input type="range" min={0} max={1000} value={Math.round(p * 1000)} aria-label="Scrub animation"
          onChange={e => { setPaused(true); setT((Number(e.target.value) / 1000) * fig.ms) }} />
      </div>
      <figcaption>{fig.caption}</figcaption>
    </figure>
  )
}
