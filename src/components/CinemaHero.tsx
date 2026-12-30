import { lazy, Suspense, useCallback, useRef, type PointerEvent } from 'react'
import { Link } from 'react-router'
import { motion, useScroll, useTransform } from 'motion/react'
import { profile } from '../data/resume'
import { Typed } from './Motion'
import type { KeyStore } from './KeyboardHero'

const KeyboardHero = lazy(() => import('./KeyboardHero'))
const ease = [0.16, 1, 0.3, 1] as const

// Full-bleed opening banner: letterbox bars open, the title resolves out of a blur like a film title,
// a soft spotlight follows the pointer, and the whole frame drifts back as you scroll into the page.
export default function CinemaHero() {
  const keys = useRef<KeyStore>({ key: '', t: 0 })
  const onKey = useCallback((k: string) => { keys.current.key = k; keys.current.t = performance.now() }, [])
  const frame = useRef<HTMLElement>(null)
  const { scrollYProgress } = useScroll({ target: frame, offset: ['start start', 'end start'] })
  const y = useTransform(scrollYProgress, [0, 1], ['0%', '18%'])
  const fade = useTransform(scrollYProgress, [0, 0.75], [1, 0])
  const scale = useTransform(scrollYProgress, [0, 1], [1, 1.06])

  const spot = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`)
    e.currentTarget.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`)
  }
  const words = profile.title.split(' ')

  return (
    <section ref={frame} className="cine" onPointerMove={spot} aria-label="Introduction">
      <motion.div className="cine-bg" style={{ scale }} aria-hidden="true">
        <span className="cine-beam" />
        <span className="cine-sweep" />
      </motion.div>
      <div className="cine-grain" aria-hidden="true" />
      <div className="cine-vignette" aria-hidden="true" />
      <motion.span className="cine-bar top" aria-hidden="true" initial={{ height: '50%' }} animate={{ height: '7%' }} transition={{ duration: 1.6, ease, delay: 0.1 }} />
      <motion.span className="cine-bar bottom" aria-hidden="true" initial={{ height: '50%' }} animate={{ height: '7%' }} transition={{ duration: 1.6, ease, delay: 0.1 }} />

      <motion.div className="cine-stage" style={{ y, opacity: fade }}>
        <div className="cine-copy">
          <motion.p className="cine-slate" initial={{ opacity: 0, letterSpacing: '.6em' }} animate={{ opacity: 1, letterSpacing: '.28em' }} transition={{ duration: 1.8, ease, delay: 0.9 }}>
            {profile.location} · Scene 2026
          </motion.p>
          <h1 className="cine-title">
            {words.map((w, i) => (
              <motion.span key={i} className="cine-word" initial={{ opacity: 0, filter: 'blur(14px)', y: 24 }} animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }} transition={{ duration: 1.3, ease, delay: 1.1 + i * 0.12 }}>
                {w}{' '}
              </motion.span>
            ))}
          </h1>
          <motion.div className="cine-credits" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.2, delay: 1.9 }}>
            <span className="cine-rule" />
            <div>
              <strong>{profile.name}</strong>
              <span>{profile.affiliation.join('  ·  ')}</span>
              <Typed words={profile.typed} onKey={onKey} />
            </div>
          </motion.div>
          <motion.p className="cine-tagline" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, ease, delay: 2.2 }}>{profile.tagline}</motion.p>
          <motion.div className="actions cine-actions" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, ease, delay: 2.4 }}>
            <a className="button primary" href="#contact">Get in touch</a>
            <Link className="button" to="/daily/">Daily digest</Link>
            <a className="button" href={profile.resume} target="_blank" rel="noopener">Résumé</a>
            <Link className="button" to="/projects">Projects</Link>
            <Link className="button" to="/learn">Learn</Link>
            <a className="button" href="/dsa/">Learn DSA</a>
          </motion.div>
        </div>
        <motion.div className="cine-prop" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1.8, ease, delay: 1.5 }}>
          <Suspense fallback={<div className="keyboard-3d" />}>
            <KeyboardHero store={keys.current} />
          </Suspense>
        </motion.div>
      </motion.div>

      <motion.a href="#intro" className="cine-cue" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 3 }}>
        <span>Scroll</span><i />
      </motion.a>
    </section>
  )
}
