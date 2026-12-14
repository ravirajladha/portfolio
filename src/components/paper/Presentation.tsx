// A video-like player for an animated paper explainer.
//
// A deck is a list of scenes; each scene is drawn from one number p (0..1). The player owns
// the clock: it advances p with requestAnimationFrame, moves to the next scene when one ends,
// and can pause, seek, step, show captions and read the narration aloud with the browser's
// speech synthesis. Keys when focused: space/k play-pause, ←/→ scene, c captions, n narration,
// f fullscreen.
//
// URL hooks used by scripts/shoot-paper.mjs and scripts/record-paper.mjs:
//   ?pv=3:0.5   open paused on scene 3 at p = 0.5 (screenshots)
//   ?pvrec=1    fill the window, captions on, play from the start; sets window.__pvDone at the end
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { sceneMs, type Deck } from './kit'

const fmt = (ms: number) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

function pickVoice() {
  const vs = window.speechSynthesis?.getVoices() ?? []
  return vs.find(v => /en-(IN|GB)/.test(v.lang) && /natural|online|google/i.test(v.name))
    ?? vs.find(v => v.lang.startsWith('en') && /natural|online|google/i.test(v.name))
    ?? vs.find(v => v.lang.startsWith('en'))
}

export default function Presentation({ deck, video }: { deck: Deck; video?: string }) {
  const params = useMemo(() => new URLSearchParams(window.location.search), [])
  const rec = params.get('pvrec') === '1'
  const preset = params.get('pv')?.split(':').map(Number)
  const reduce = useReducedMotion()

  const durations = useMemo(() => deck.scenes.map(sceneMs), [deck])
  const total = durations.reduce((a, b) => a + b, 0)
  const n = deck.scenes.length

  const [i, setI] = useState(preset ? Math.min(n - 1, preset[0] ?? 0) : 0)
  const [t, setT] = useState(preset ? (preset[1] ?? 0) * durations[Math.min(n - 1, preset[0] ?? 0)] : 0)
  const [playing, setPlaying] = useState(rec)
  const [started, setStarted] = useState(rec || !!preset)
  const [cc, setCc] = useState(true)
  const [voice, setVoice] = useState(false)
  const speaking = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  const state = useRef({ i, t, playing })
  state.current = { i, t, playing }

  const speak = useCallback((k: number) => {
    const synth = window.speechSynthesis
    if (!synth) return
    synth.cancel()
    const u = new SpeechSynthesisUtterance(deck.scenes[k].say)
    const v = pickVoice(); if (v) u.voice = v
    u.rate = 1.03
    u.onend = () => { speaking.current = false }
    u.onerror = () => { speaking.current = false }
    speaking.current = true
    synth.speak(u)
  }, [deck])

  // The clock.
  useEffect(() => {
    if (!playing) return
    let last = performance.now(), raf = 0
    const tick = (now: number) => {
      const dt = now - last; last = now
      const { i: k, t: cur } = state.current
      const next = cur + dt
      if (next < durations[k] || (voice && speaking.current)) {
        setT(Math.min(next, durations[k]))
      } else if (k < n - 1) {
        setI(k + 1); setT(0)
        if (voice) speak(k + 1)
      } else {
        setT(durations[k]); setPlaying(false)
        ;(window as unknown as { __pvDone?: boolean }).__pvDone = true
        return
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, durations, n, voice, speak])

  useEffect(() => () => window.speechSynthesis?.cancel(), [])

  const atEnd = i === n - 1 && t >= durations[n - 1]
  const play = () => {
    setStarted(true)
    if (atEnd) { setI(0); setT(0); if (voice) speak(0) }
    else if (voice) speak(i)
    setPlaying(true)
  }
  const pause = () => { setPlaying(false); window.speechSynthesis?.cancel(); speaking.current = false }
  const toggle = () => (playing ? pause() : play())
  const go = (k: number, ms = 0) => {
    const kk = Math.max(0, Math.min(n - 1, k))
    setStarted(true); setI(kk); setT(ms)
    if (playing && voice) speak(kk)
  }
  const toggleVoice = () => {
    if (voice) { window.speechSynthesis?.cancel(); speaking.current = false; setVoice(false) }
    else { setVoice(true); if (playing) speak(i) }
  }
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else box.current?.requestFullscreen?.()
  }
  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    let ms = ((e.clientX - r.left) / r.width) * total
    for (let k = 0; k < n; k++) {
      if (ms <= durations[k] || k === n - 1) { go(k, Math.min(ms, durations[k])); return }
      ms -= durations[k]
    }
  }
  const onKey = (e: React.KeyboardEvent) => {
    const k = e.key.toLowerCase()
    if (k === ' ' || k === 'k') { e.preventDefault(); toggle() }
    else if (k === 'arrowright') { e.preventDefault(); go(i + 1) }
    else if (k === 'arrowleft') { e.preventDefault(); go(t > 1500 ? i : i - 1) }
    else if (k === 'c') setCc(v => !v)
    else if (k === 'n') toggleVoice()
    else if (k === 'f') fullscreen()
  }

  const scene = deck.scenes[i]
  const p = reduce && !rec ? 1 : Math.min(1, t / durations[i])
  const elapsed = durations.slice(0, i).reduce((a, b) => a + b, 0) + t
  const View = scene.View

  return (
    <div ref={box} className={`pv${rec ? ' pv-rec' : ''}`} tabIndex={0} onKeyDown={onKey} role="region" aria-label={`Animated presentation: ${deck.title}`}>
      <div className="pv-stage" onClick={started ? toggle : play}>
        <svg viewBox="0 0 960 540" role="img" aria-label={`${scene.title}. ${scene.say}`}>
          <View p={p} />
        </svg>
        {!started && (
          <div className="pv-poster">
            <p className="mono small">Animated explainer · {n} scenes · {fmt(total)}</p>
            <h3>{deck.title}</h3>
            {deck.subtitle && <p className="muted">{deck.subtitle}</p>}
            <button type="button" className="pv-big" aria-label="Play presentation">▶</button>
          </div>
        )}
        {started && !playing && !rec && <span className="pv-paused" aria-hidden="true">{atEnd ? '↺' : '▶'}</span>}
      </div>
      {cc && started && <p className="pv-cap" aria-live="polite">{scene.say}</p>}
      <div className="pv-bar" onClick={seek} role="slider" aria-label="Seek" aria-valuemin={0} aria-valuemax={Math.round(total / 1000)} aria-valuenow={Math.round(elapsed / 1000)}>
        {durations.map((d, k) => (
          <span key={k} style={{ flexGrow: d }} title={`${k + 1}. ${deck.scenes[k].title}`}>
            <i style={{ width: `${k < i ? 100 : k === i ? (t / d) * 100 : 0}%` }} />
          </span>
        ))}
      </div>
      {!rec && (
        <div className="pv-ctl">
          <button type="button" onClick={() => go(i - 1)} aria-label="Previous scene">⏮</button>
          <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} className="pv-main">{playing ? '❚❚' : atEnd ? '↺' : '▶'}</button>
          <button type="button" onClick={() => go(i + 1)} aria-label="Next scene">⏭</button>
          <span className="pv-where mono">{i + 1}/{n} · {scene.title}</span>
          <span className="pv-time mono">{fmt(elapsed)} / {fmt(total)}</span>
          <button type="button" onClick={() => setCc(v => !v)} aria-pressed={cc} title="Captions (c)">CC</button>
          <button type="button" onClick={toggleVoice} aria-pressed={voice} title="Read the narration aloud (n)">🔊 Voice</button>
          <button type="button" onClick={fullscreen} title="Fullscreen (f)" aria-label="Fullscreen">⛶</button>
          {video && <a className="pv-dl" href={video} download title="Download as a video file (captions included)">⬇ Video</a>}
        </div>
      )}
      {!rec && (
        <ol className="pv-chapters">
          {deck.scenes.map((s, k) => (
            <li key={k}><button type="button" className={k === i ? 'on' : ''} onClick={() => go(k)}>{k + 1}. {s.title}</button></li>
          ))}
        </ol>
      )}
    </div>
  )
}
