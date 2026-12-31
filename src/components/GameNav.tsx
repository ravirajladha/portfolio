import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'motion/react'
import ThemeToggle from './ThemeToggle'

// Each home section is a "level". Visiting one for the first time unlocks it.
const levels = [
  { id: 'top', label: 'Start', icon: '🎮', to: '/' },
  { id: 'experience', label: 'Experience', icon: '💼', to: '/#experience' },
  { id: 'sectors', label: 'Quests', icon: '🗺️', to: '/#sectors' },
  { id: 'ai', label: 'AI/ML', icon: '🧠', to: '/#ai' },
  { id: 'architecture', label: 'Stack', icon: '🛠️', to: '/#architecture' },
  { id: 'contact', label: 'Contact', icon: '📮', to: '/#contact' },
]
const daily = { id: '/daily', label: 'Daily digest', icon: '🗞️', to: '/daily/' }
// The DSA book is a separate static app under /dsa/, so its link loads a new page.
const dsa = { id: '/dsa', label: 'DSA', icon: '🧮', to: '/dsa/' }
const pages = [
  { id: '/bits', label: 'BITS MTech', icon: '🎓', to: '/bits' },
  dsa,
  { id: '/projects', label: 'Projects', icon: '🧩', to: '/projects' },
  { id: '/lab', label: 'Lab', icon: '🧪', to: '/lab' },
  { id: '/blog', label: 'Blog', icon: '✍️', to: '/blog' },
  { id: '/learn', label: 'Learn', icon: '📚', to: '/learn' },
  { id: '/epoch', label: 'Epoch', icon: '📱', to: '/epoch' },
  { id: '/formsdone', label: 'FormsDone', icon: '📺', to: '/formsdone' },
]

export default function GameNav() {
  const { pathname, hash } = useLocation()
  const home = pathname === '/'
  const [active, setActive] = useState('top')
  const [visited, setVisited] = useState<Set<string>>(() => new Set(['top']))
  const [toast, setToast] = useState<string | null>(null)
  const [xp, setXp] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const { scrollYProgress } = useScroll()
  useMotionValueEvent(scrollYProgress, 'change', v => setXp(Math.round(v * 100)))

  // Track which level is on screen, and unlock it the first time.
  useEffect(() => {
    if (!home) return
    const els = levels.map(l => document.getElementById(l.id)).filter(Boolean) as HTMLElement[]
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (!e.isIntersecting) return
        const id = e.target.id
        setActive(id)
        setVisited(prev => {
          if (prev.has(id)) return prev
          const label = levels.find(l => l.id === id)?.label
          clearTimeout(timer.current)
          setToast(`Unlocked: ${label}`)
          timer.current = setTimeout(() => setToast(null), 2200)
          return new Set(prev).add(id)
        })
      })
    }, { rootMargin: '-45% 0px -50% 0px' })
    els.forEach(el => io.observe(el))
    return () => io.disconnect()
  }, [home])

  const current = home ? active : pathname.startsWith('/blog') ? '/blog' : pathname.startsWith('/learn') ? '/learn' : pathname.startsWith('/lab') ? '/lab' : pathname.startsWith('/bits') ? '/bits' : pathname.startsWith('/daily') ? '/daily' : pathname.replace(/\/$/, '')
  const level = visited.size

  // Phones and tablets: a Menu button opens the full list with names.
  const [open, setOpen] = useState(false)
  const bar = useRef<HTMLElement>(null), menuButton = useRef<HTMLButtonElement>(null)
  useEffect(() => setOpen(false), [pathname, hash])
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); menuButton.current?.focus() } }
    const away = (e: PointerEvent) => { if (!bar.current?.contains(e.target as Node)) setOpen(false) }
    addEventListener('keydown', key); addEventListener('pointerdown', away)
    return () => { removeEventListener('keydown', key); removeEventListener('pointerdown', away) }
  }, [open])
  const link = (item: typeof daily) => (
    <Link key={item.id} to={item.to} reloadDocument={item.id === dsa.id} className={current === item.id ? 'on' : ''} aria-current={current === item.id ? 'page' : undefined} onClick={() => setOpen(false)}>
      <span aria-hidden="true">{item.icon}</span>{item.label}
    </Link>
  )

  return (
    <>
      <header className="hud" ref={bar}>
        <Link to="/" className="hud-logo" aria-label="Home">
          <span className="hud-avatar">R</span>
          <span className="hud-lvl">LVL {level}</span>
        </Link>
        <nav className="hud-nav" aria-label="Main">
          {[daily, ...levels.slice(1), ...pages].map(item => {
            const on = current === item.id
            return (
              <Link key={item.id} to={item.to} reloadDocument={item.id === dsa.id} className={'hud-item' + (on ? ' on' : '')} aria-current={on ? 'page' : undefined}>
                {on && <motion.span layoutId="hud-pill" className="hud-pill" transition={{ type: 'spring', stiffness: 420, damping: 32 }} />}
                <span className="hud-icon" aria-hidden="true">{item.icon}</span>
                <span className="hud-label">{item.label}</span>
                {home && visited.has(item.id) && !on && <span className="hud-check" aria-label="visited">✓</span>}
              </Link>
            )
          })}
        </nav>
        <Link to={daily.to} className={'hud-quick' + (current === daily.id ? ' on' : '')} aria-current={current === daily.id ? 'page' : undefined}>{daily.label}</Link>
        <button ref={menuButton} type="button" className="hud-menu" aria-expanded={open} aria-controls="hud-panel" onClick={() => setOpen(o => !o)}><i aria-hidden="true" />{open ? 'Close' : 'Menu'}</button>
        <nav id="hud-panel" className="hud-panel" aria-label="All pages" hidden={!open}>
          <div><p>Read and play</p>{[daily, ...pages].map(link)}</div>
          <div><p>About Ravi</p>{levels.map(l => link(l.id === 'top' ? { ...l, label: 'Home', icon: '🏠' } : l))}</div>
        </nav>
        <div className="hud-xp" title={`${xp}% explored`}>
          <span className="mono">XP</span>
          <div className="hud-bar"><motion.div className="hud-fill" animate={{ width: `${xp}%` }} transition={{ type: 'spring', stiffness: 200, damping: 30 }} /></div>
        </div>
        <ThemeToggle />
      </header>
      <AnimatePresence>
        {toast && (
          <motion.div className="achievement" role="status" initial={{ opacity: 0, y: -20, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -12 }} transition={{ type: 'spring', stiffness: 400, damping: 25 }}>
            🏆 <b>Achievement</b> {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
