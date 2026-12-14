// Building blocks for the animated paper explainers (src/papers/*.tsx).
//
// Every scene and loop figure is a pure function of one number, p, that runs from 0 to 1
// over the scene. Nothing animates on its own clock, so the player can pause, seek and
// screenshot any frame exactly. Use the helpers below to turn p into per-element timing:
//
//   const a = io(p, 0.1, 0.3)   // eases 0 -> 1 while p goes from 0.1 to 0.3
//   <In t={a}><Box ... /></In>   // fades and lifts the box in over that window
//
// Coordinates: scenes draw in a 960 x 540 SVG (16:9). Figures are 960 wide, height set per figure.
import type { FC, ReactNode } from 'react'

// ---------- types for a paper module ----------

export type Frame = { p: number }

export type Scene = {
  title: string          // chapter name shown in the player
  say: string            // narration: shown as a caption and spoken when narration is on
  ms?: number            // scene length; default grows with the narration length
  View: FC<Frame>
}

export type Deck = { title: string; subtitle?: string; scenes: Scene[] }

// A loop figure replays its animation while it is on screen. An interactive figure is a
// plain component with its own controls.
export type Figure = { caption: string; h?: number } & ({ ms: number; View: FC<Frame> } | { Component: FC })

export type PaperModule = { deck: Deck; figures: Record<string, Figure> }

export const sceneMs = (s: Scene) => s.ms ?? Math.max(7000, s.say.split(/\s+/).length * 390 + 1500)

// ---------- timing ----------

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
/** Linear 0..1 progress of p inside the window [a, b]. */
export const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a))
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)
/** Eased 0..1 progress of p inside [a, b]. The workhorse. */
export const io = (p: number, a: number, b: number) => easeInOut(seg(p, a, b))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/** Index of the current step when p is split into n equal steps (0..n-1). */
export const stepOf = (p: number, n: number) => Math.min(n - 1, Math.floor(p * n))
/** Staggered entrances: the i-th of n items appears between start and end. */
export const stagger = (p: number, i: number, n: number, start = 0.05, end = 0.6, each = 0.25) => {
  const span = (end - start) / Math.max(1, n - 1 + 1 / each)
  const a = start + i * span
  return io(p, a, a + span / each)
}

// ---------- palette ----------
// ink/muted/rule follow the site theme. accent is the site's gold. a, b, c, d are four
// muted hues for diagrams that need categories (e.g. Q, K, V). They adapt to light/dark.
export type Tone = 'ink' | 'muted' | 'accent' | 'a' | 'b' | 'c' | 'd' | 'rule'
export const col = (t: Tone) => `var(--pv-${t})`

// ---------- primitives ----------

/** Fades and slides its children in as t goes 0 -> 1. */
export function In({ t, dx = 0, dy = 14, children }: { t: number; dx?: number; dy?: number; children: ReactNode }) {
  if (t <= 0) return null
  return <g opacity={t} transform={`translate(${(1 - t) * dx} ${(1 - t) * dy})`}>{children}</g>
}

export function Txt({ x, y, children, size = 22, tone = 'ink', anchor = 'start', weight = 400, mono = false, o = 1, italic = false }: {
  x: number; y: number; children: ReactNode; size?: number; tone?: Tone; anchor?: 'start' | 'middle' | 'end'; weight?: number; mono?: boolean; o?: number; italic?: boolean
}) {
  return (
    <text x={x} y={y} fontSize={size} fill={col(tone)} textAnchor={anchor} fontWeight={weight} opacity={o}
      fontStyle={italic ? 'italic' : undefined} className={mono ? 'pv-mono' : undefined} dominantBaseline="middle">
      {children}
    </text>
  )
}

/** Rounded box with an optional centred label. fill = tinted background of the tone. */
export function Box({ x, y, w, h, label, sub, tone = 'ink', fill = 0.1, size = 20, r = 10, o = 1, mono = false, dashed = false, stroke = 1.6 }: {
  x: number; y: number; w: number; h: number; label?: ReactNode; sub?: ReactNode; tone?: Tone; fill?: number; size?: number; r?: number; o?: number; mono?: boolean; dashed?: boolean; stroke?: number
}) {
  return (
    <g opacity={o}>
      <rect x={x} y={y} width={w} height={h} rx={r} fill={col(tone)} fillOpacity={fill} stroke={col(tone)} strokeWidth={stroke} strokeDasharray={dashed ? '6 5' : undefined} />
      {label !== undefined && <Txt x={x + w / 2} y={y + h / 2 - (sub ? size * 0.45 : 0)} size={size} anchor="middle" mono={mono} weight={500}>{label}</Txt>}
      {sub !== undefined && <Txt x={x + w / 2} y={y + h / 2 + size * 0.75} size={size * 0.65} anchor="middle" tone="muted" mono={mono}>{sub}</Txt>}
    </g>
  )
}

/** Straight arrow that draws itself as `draw` goes 0 -> 1. */
export function Arrow({ x1, y1, x2, y2, draw = 1, tone = 'muted', width = 2, head = true, dashed = false, o = 1 }: {
  x1: number; y1: number; x2: number; y2: number; draw?: number; tone?: Tone; width?: number; head?: boolean; dashed?: boolean; o?: number
}) {
  if (draw <= 0) return null
  const ex = lerp(x1, x2, draw), ey = lerp(y1, y2, draw)
  const ang = Math.atan2(y2 - y1, x2 - x1), hl = 9 + width * 1.5
  const p1 = `${ex - hl * Math.cos(ang - 0.45)},${ey - hl * Math.sin(ang - 0.45)}`
  const p2 = `${ex - hl * Math.cos(ang + 0.45)},${ey - hl * Math.sin(ang + 0.45)}`
  return (
    <g opacity={o} stroke={col(tone)} fill={col(tone)}>
      <line x1={x1} y1={y1} x2={ex} y2={ey} strokeWidth={width} strokeDasharray={dashed ? '6 6' : undefined} />
      {head && draw > 0.6 && <polygon points={`${ex},${ey} ${p1} ${p2}`} stroke="none" />}
    </g>
  )
}

/** Any SVG path that draws itself (uses pathLength so no measuring is needed). */
export function Path({ d, draw = 1, tone = 'muted', width = 2, fill = 'none', o = 1, dashed = false }: {
  d: string; draw?: number; tone?: Tone; width?: number; fill?: string; o?: number; dashed?: boolean
}) {
  if (draw <= 0) return null
  return <path d={d} pathLength={1} fill={fill} stroke={col(tone)} strokeWidth={width} opacity={o}
    strokeDasharray={dashed ? '0.012 0.01' : '1 1'} strokeDashoffset={dashed ? undefined : 1 - draw} strokeLinecap="round" />
}

/** A grid of cells whose fill strength comes from value(i, j) in 0..1. Good for attention and similarity matrices. */
export function Grid({ x, y, rows, cols, cell, value, tone = 'accent', gap = 3, show = 1, label }: {
  x: number; y: number; rows: number; cols: number; cell: number; value: (i: number, j: number) => number; tone?: Tone; gap?: number; show?: number
  label?: (i: number, j: number) => ReactNode
}) {
  const out: ReactNode[] = []
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const v = clamp(value(i, j))
    const k = i * cols + j
    const vis = clamp(show * rows * cols - k)
    if (vis <= 0) continue
    out.push(
      <g key={k} opacity={vis}>
        <rect x={x + j * (cell + gap)} y={y + i * (cell + gap)} width={cell} height={cell} rx={3}
          fill={col(tone)} fillOpacity={0.06 + v * 0.9} stroke={col('rule')} strokeWidth={1} />
        {label && <Txt x={x + j * (cell + gap) + cell / 2} y={y + i * (cell + gap) + cell / 2} size={cell * 0.32} anchor="middle" mono tone={v > 0.55 ? 'ink' : 'muted'}>{label(i, j)}</Txt>}
      </g>,
    )
  }
  return <g>{out}</g>
}

/** Horizontal bar chart that grows with t. */
export function Bars({ x, y, w, data, max, t = 1, row = 40, tone = 'accent', fmt = (v: number) => String(v), labelW = 200 }: {
  x: number; y: number; w: number; data: { label: string; value: number; tone?: Tone }[]; max: number; t?: number; row?: number; tone?: Tone; fmt?: (v: number) => string; labelW?: number
}) {
  return (
    <g>
      {data.map((d, i) => {
        const len = (w - labelW - 80) * (d.value / max) * t
        return (
          <g key={d.label}>
            <Txt x={x + labelW - 12} y={y + i * row + row / 2 - 4} size={17} anchor="end" tone="muted">{d.label}</Txt>
            <rect x={x + labelW} y={y + i * row + 4} width={Math.max(0, len)} height={row - 16} rx={4} fill={col(d.tone ?? tone)} fillOpacity={0.85} />
            <Txt x={x + labelW + len + 10} y={y + i * row + row / 2 - 4} size={17} mono>{fmt(Math.round(d.value * t * 10) / 10)}</Txt>
          </g>
        )
      })}
    </g>
  )
}

/** Number that counts up with t. */
export function Count({ x, y, to, t, size = 48, tone = 'accent', suffix = '', decimals = 0, anchor = 'middle' }: {
  x: number; y: number; to: number; t: number; size?: number; tone?: Tone; suffix?: string; decimals?: number; anchor?: 'start' | 'middle' | 'end'
}) {
  return <Txt x={x} y={y} size={size} tone={tone} anchor={anchor} weight={600} mono>{(to * t).toFixed(decimals)}{suffix}</Txt>
}

/** A small token chip, the basic unit of most language diagrams. */
export function Token({ x, y, text, tone = 'ink', w, h = 40, size = 18, o = 1, fill = 0.12 }: {
  x: number; y: number; text: string; tone?: Tone; w?: number; h?: number; size?: number; o?: number; fill?: number
}) {
  const width = w ?? Math.max(44, text.length * size * 0.62 + 22)
  return <Box x={x} y={y} w={width} h={h} label={text} tone={tone} size={size} mono r={7} o={o} fill={fill} />
}

/** Width a Token will take, so rows of tokens can be laid out. */
export const tokenW = (text: string, size = 18) => Math.max(44, text.length * size * 0.62 + 22)

/** Big centred title card: used for the first and last scenes. */
export function TitleCard({ p, kicker, title, lines = [] }: { p: number; kicker: string; title: string; lines?: string[] }) {
  return (
    <g>
      <In t={io(p, 0, 0.15)}><Txt x={480} y={150} size={18} tone="accent" anchor="middle" mono>{kicker}</Txt></In>
      <In t={io(p, 0.05, 0.25)}><Txt x={480} y={225} size={46} anchor="middle" weight={650}>{title}</Txt></In>
      {lines.map((l, i) => (
        <In key={i} t={io(p, 0.2 + i * 0.1, 0.35 + i * 0.1)}><Txt x={480} y={305 + i * 42} size={22} tone="muted" anchor="middle">{l}</Txt></In>
      ))}
    </g>
  )
}

/** On-stage scene heading (top-left), so a recorded video reads without the player chrome. */
export function SceneHead({ p, title, kicker }: { p: number; title: string; kicker?: string }) {
  const t = io(p, 0, 0.08)
  return (
    <g opacity={t}>
      {kicker && <Txt x={48} y={40} size={14} tone="accent" mono>{kicker}</Txt>}
      <Txt x={48} y={kicker ? 72 : 56} size={28} weight={650}>{title}</Txt>
    </g>
  )
}

/** x positions for a centred row of tokens. Returns [x, width] per token. */
export function tokenRow(texts: string[], cx = 480, size = 18, gap = 10): [number, number][] {
  const ws = texts.map(t => tokenW(t, size))
  const total = ws.reduce((a, b) => a + b, 0) + gap * (texts.length - 1)
  let x = cx - total / 2
  return ws.map(w => { const r: [number, number] = [x, w]; x += w + gap; return r })
}

/** softmax of a list of numbers. */
export const softmax = (xs: number[]) => { const m = Math.max(...xs); const e = xs.map(v => Math.exp(v - m)); const s = e.reduce((a, b) => a + b, 0); return e.map(v => v / s) }
