// Animated explainer for "Chain-of-Thought Prompting Elicits Reasoning in Large Language Models"
// (Wei et al., Google Brain, NeurIPS 2022, arXiv 2201.11903). Part 10 of the paper series.
// Every number on screen comes from the paper (Figure 1, Figure 2, Section 3.2, Tables 1, 2, 4, 5, 6, 7).
// Helpers: src/components/paper/kit.tsx. How a module is put together: docs/paper-explainers.md.
import type { ReactNode } from 'react'
import {
  Arrow, Bars, Box, In, Path, SceneHead, TitleCard, Txt,
  col, io, seg, stagger,
  type Frame, type PaperModule, type Scene, type Tone,
} from '../components/paper/kit'

// ---------- local helpers ----------

// A run of words in one tone. Paragraphs are lists of runs so the reasoning inside an answer
// can be coloured differently from the final answer, as in the paper's Figure 1.
type Run = { t: string; tone?: Tone }
type Word = { w: string; tone: Tone }

/** Greedy word wrap of coloured runs into lines of at most maxChars characters (monospace). */
function wrap(runs: Run[], maxChars: number): Word[][] {
  const words: Word[] = runs.flatMap(r => r.t.split(' ').filter(Boolean).map(w => ({ w, tone: r.tone ?? 'ink' })))
  const lines: Word[][] = [[]]
  let len = 0
  for (const wd of words) {
    const add = (len ? 1 : 0) + wd.w.length
    if (len + add > maxChars && len > 0) { lines.push([]); len = 0 }
    lines[lines.length - 1].push(wd)
    len += (len ? 1 : 0) + wd.w.length
  }
  return lines
}

/** Monospace paragraph from coloured runs. `show` (0..1) reveals words one by one, like a model typing. */
function Para({ x, y, runs, width, size = 15, lh = 1.45, show = 1 }: {
  x: number; y: number; runs: Run[]; width: number; size?: number; lh?: number; show?: number
}) {
  const lines = wrap(runs, Math.floor(width / (size * 0.61)))
  const total = lines.reduce((a, l) => a + l.length, 0)
  let left = Math.floor(show * total + 1e-6)
  return (
    <g>
      {lines.map((line, i) => {
        const vis = line.slice(0, Math.max(0, left))
        left -= line.length
        if (!vis.length) return null
        return (
          <text key={i} x={x} y={y + i * size * lh} fontSize={size} className="pv-mono" dominantBaseline="middle">
            {vis.map((wd, j) => <tspan key={j} fill={col(wd.tone)}>{(j ? ' ' : '') + wd.w}</tspan>)}
          </text>
        )
      })}
    </g>
  )
}

/** Number of lines a paragraph will take (to stack paragraphs). */
const linesOf = (runs: Run[], width: number, size = 15) => wrap(runs, Math.floor(width / (size * 0.61))).length

/** Several plain text lines. */
function Lines({ x, y, lines, size = 16, tone = 'muted', lh = 1.4, anchor = 'start', weight = 400 }: {
  x: number; y: number; lines: ReactNode[]; size?: number; tone?: Tone; lh?: number; anchor?: 'start' | 'middle' | 'end'; weight?: number
}) {
  return <g>{lines.map((l, i) => <Txt key={i} x={x} y={y + i * size * lh} size={size} tone={tone} anchor={anchor} weight={weight}>{l}</Txt>)}</g>
}

/** A small round mark: tick or cross. */
function Mark({ x, y, ok, r = 16 }: { x: number; y: number; ok: boolean; r?: number }) {
  const tone: Tone = ok ? 'c' : 'd'
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={col(tone)} fillOpacity={0.18} stroke={col(tone)} strokeWidth={1.6} />
      {ok
        ? <path d={`M${x - r * 0.45},${y + r * 0.02} L${x - r * 0.1},${y + r * 0.38} L${x + r * 0.5},${y - r * 0.38}`} fill="none" stroke={col(tone)} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
        : <path d={`M${x - r * 0.38},${y - r * 0.38} L${x + r * 0.38},${y + r * 0.38} M${x + r * 0.38},${y - r * 0.38} L${x - r * 0.38},${y + r * 0.38}`} stroke={col(tone)} strokeWidth={2.6} strokeLinecap="round" />}
    </g>
  )
}

// ---------- shared data (all from the paper) ----------

const ROGER_Q = 'Q: Roger has 5 tennis balls. He buys 2 more cans of tennis balls. Each can has 3 tennis balls. How many tennis balls does he have now?'
const ROGER_COT = 'Roger started with 5 balls. 2 cans of 3 tennis balls each is 6 tennis balls. 5 + 6 = 11.'
const APPLE_Q = 'Q: The cafeteria had 23 apples. If they used 20 to make lunch and bought 6 more, how many apples do they have?'
const APPLE_COT = 'The cafeteria had 23 apples originally. They used 20 to make lunch. So they had 23 - 20 = 3. They bought 6 more apples, so they have 3 + 6 = 9.'

// Table 2, GSM8K solve rate (%), standard vs chain of thought. Sizes in billions of parameters.
type Pt = { s: number; std: number; cot: number }
const FAMILIES: { name: string; ticks: number[]; tickLabels: string[]; pts: Pt[] }[] = [
  { name: 'LaMDA', ticks: [0.42, 8, 137], tickLabels: ['0.4', '8', '137'], pts: [
    { s: 0.42, std: 2.6, cot: 0.4 }, { s: 2, std: 3.6, cot: 1.9 }, { s: 8, std: 3.2, cot: 1.6 }, { s: 68, std: 5.7, cot: 8.2 }, { s: 137, std: 6.5, cot: 14.3 }] },
  { name: 'GPT-3', ticks: [0.35, 6.7, 175], tickLabels: ['0.4', '7', '175'], pts: [
    { s: 0.35, std: 2.2, cot: 0.5 }, { s: 1.3, std: 2.4, cot: 0.5 }, { s: 6.7, std: 4.0, cot: 2.4 }, { s: 175, std: 15.6, cot: 46.9 }] },
  { name: 'PaLM', ticks: [8, 62, 540], tickLabels: ['8', '62', '540'], pts: [
    { s: 8, std: 4.9, cot: 4.1 }, { s: 62, std: 9.6, cot: 29.9 }, { s: 540, std: 17.9, cot: 56.9 }] },
]

// ---------- scenes ----------

function Intro({ p }: Frame) {
  // a chain of linked steps along the bottom, drawing itself left to right
  const xs = [120, 250, 380, 510, 640, 770]
  return (
    <g>
      {xs.map((x, i) => (
        <g key={i}>
          <In t={io(p, 0.1 + i * 0.07, 0.2 + i * 0.07)}>
            <circle cx={x} cy={450} r={i === xs.length - 1 ? 14 : 9} fill={col(i === xs.length - 1 ? 'accent' : 'b')} fillOpacity={0.6} />
          </In>
          {i < xs.length - 1 && <Arrow x1={x + 14} y1={450} x2={xs[i + 1] - 16} y2={450} draw={io(p, 0.15 + i * 0.07, 0.25 + i * 0.07)} tone="b" width={1.5} />}
        </g>
      ))}
      <In t={io(p, 0.55, 0.7)}><Txt x={xs[5] + 30} y={450} size={16} tone="accent" mono>answer</Txt></In>
      <TitleCard p={p} kicker="Wei et al. · Google Brain · NeurIPS 2022" title="Chain-of-Thought Prompting"
        lines={['Show the model worked examples, and it starts showing its work.', 'Better multi-step reasoning, from the prompt alone.']} />
    </g>
  )
}

function Problem({ p }: Frame) {
  const x0 = 90, base = 430, top = 150, max = 60
  const y = (v: number) => base - (v / max) * (base - top)
  const bars = [{ l: '8B', v: 4.9 }, { l: '62B', v: 9.6 }, { l: '540B', v: 17.9 }]
  const grow = io(p, 0.08, 0.35)
  return (
    <g>
      <SceneHead p={p} kicker="The problem" title="Bigger models, still bad at multi-step maths" />
      <Txt x={x0 - 30} y={118} size={15} tone="muted">GSM8K solve rate (%), PaLM, standard prompting</Txt>
      {[0, 20, 40, 60].map(v => (
        <g key={v}>
          <line x1={x0} x2={440} y1={y(v)} y2={y(v)} stroke={col('rule')} strokeWidth={1} />
          <Txt x={x0 - 10} y={y(v)} size={13} anchor="end" tone="muted" mono>{v}</Txt>
        </g>
      ))}
      {bars.map((b, i) => {
        const bx = x0 + 40 + i * 115, h = (base - y(b.v)) * grow
        return (
          <g key={b.l}>
            <rect x={bx} y={base - h} width={60} height={h} rx={4} fill={col('muted')} fillOpacity={0.75} />
            {grow > 0.5 && <Txt x={bx + 30} y={base - h - 14} size={16} anchor="middle" mono>{b.v.toFixed(1)}</Txt>}
            <Txt x={bx + 30} y={base + 18} size={15} anchor="middle" tone="muted" mono>{b.l}</Txt>
          </g>
        )
      })}
      <g opacity={io(p, 0.3, 0.42)}>
        <line x1={x0} x2={440} y1={y(55)} y2={y(55)} stroke={col('b')} strokeWidth={2} strokeDasharray="7 5" />
        <Txt x={x0 + 6} y={y(55) - 16} size={14} tone="b">prior best, a fine-tuned model: 55</Txt>
      </g>

      <In t={io(p, 0.42, 0.54)} dx={16} dy={0}>
        <Box x={500} y={120} w={420} h={96} tone="b" fill={0.08} />
        <Txt x={520} y={148} size={18} weight={600} tone="b">Idea 1: train on worked solutions</Txt>
        <Lines x={520} y={178} size={15} lines={['Works, but needs a large set of hand-written', 'rationales for every task.']} />
      </In>
      <In t={io(p, 0.54, 0.66)} dx={16} dy={0}>
        <Box x={500} y={232} w={420} h={96} tone="c" fill={0.08} />
        <Txt x={520} y={260} size={18} weight={600} tone="c">Idea 2: few-shot prompting</Txt>
        <Lines x={520} y={290} size={15} lines={['No training, one model for many tasks,', 'but weak on reasoning, and flat with scale.']} />
      </In>
      <In t={io(p, 0.68, 0.8)} dx={16} dy={0}>
        <Box x={500} y={348} w={420} h={84} tone="accent" fill={0.14} />
        <Txt x={520} y={376} size={18} weight={650} tone="accent">This paper: few-shot prompting</Txt>
        <Txt x={520} y={404} size={18} weight={650} tone="accent">with worked solutions in the examples</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={505} size={17} anchor="middle" tone="muted">From 8B to 540B parameters, PaLM still solves under a fifth of these maths problems.</Txt></In>
    </g>
  )
}

/** The paper's Figure 1, one side at a time. */
function PromptPanel({ p, cot }: { p: number; cot: boolean }) {
  const X = 60, W = 600, size = 15, lh = size * 1.45
  const ex: Run[] = cot ? [{ t: 'A:' }, { t: ROGER_COT, tone: 'c' }, { t: 'The answer is 11.' }] : [{ t: 'A: The answer is 11.' }]
  const out: Run[] = cot ? [{ t: 'A:' }, { t: APPLE_COT, tone: 'c' }, { t: 'The answer is 9.' }] : [{ t: 'A: The answer is 27.' }]
  const nQ = linesOf([{ t: ROGER_Q }], W, size), nA = linesOf(ex, W, size), nT = linesOf([{ t: APPLE_Q }], W, size)
  const y0 = 140
  const yA = y0 + nQ * lh + 6
  const yT = yA + nA * lh + 22
  const inBottom = yT + nT * lh + 2
  const yOut = inBottom + 50
  const nOut = linesOf(out, W, size)
  const outBottom = yOut + 26 + nOut * lh
  const tIn = io(p, 0.04, 0.16), tEx = io(p, 0.12, 0.26), tTest = io(p, 0.26, 0.38)
  const type = seg(p, 0.42, cot ? 0.74 : 0.52)
  const verdict = io(p, cot ? 0.76 : 0.56, cot ? 0.84 : 0.64)
  return (
    <g>
      <In t={tIn}>
        <rect x={X - 16} y={y0 - 28} width={W + 32} height={inBottom - y0 + 30} rx={10} fill={col('ink')} fillOpacity={0.03} stroke={col('rule')} />
        <Txt x={X - 4} y={y0 - 40} size={13} tone="muted" mono>MODEL INPUT</Txt>
        <Para x={X} y={y0} runs={[{ t: ROGER_Q }]} width={W} size={size} />
      </In>
      <In t={tEx}><Para x={X} y={yA} runs={ex} width={W} size={size} /></In>
      <In t={tTest}><Para x={X} y={yT} runs={[{ t: APPLE_Q }]} width={W} size={size} /></In>
      {type > 0 && (
        <g>
          <rect x={X - 16} y={yOut - 12} width={W + 32} height={outBottom - yOut + 8} rx={10} fill={col(cot ? 'c' : 'd')} fillOpacity={0.06} stroke={col(cot ? 'c' : 'd')} strokeOpacity={0.6} />
          <Txt x={X - 4} y={yOut - 24} size={13} tone="muted" mono>MODEL OUTPUT</Txt>
          <Para x={X} y={yOut + 12} runs={out} width={W} size={size} show={type} />
        </g>
      )}
      {/* right-hand notes */}
      <In t={tEx} dx={14} dy={0}>
        <Txt x={700} y={yA} size={15} tone={cot ? 'c' : 'muted'}>{cot ? '← exemplar with its reasoning' : '← exemplar: question, answer'}</Txt>
        <Txt x={720} y={yA + 22} size={14} tone="muted">(1 of 8 in the paper's prompt)</Txt>
      </In>
      <In t={tTest} dx={14} dy={0}><Txt x={700} y={yT} size={15} tone="muted">← the new question</Txt></In>
      <In t={verdict} dx={14} dy={0}>
        <Mark x={722} y={yOut + 26} ok={cot} r={20} />
        <Txt x={756} y={yOut + 18} size={30} weight={650} mono tone={cot ? 'c' : 'd'}>{cot ? '9' : '27'}</Txt>
        <Txt x={756} y={yOut + 48} size={15} tone="muted">{cot ? 'correct' : 'wrong: 23 − 20 + 6 = 9'}</Txt>
      </In>
    </g>
  )
}

function Standard({ p }: Frame) {
  return (
    <g>
      <SceneHead p={p} kicker="Standard few-shot prompting" title="Show question → answer, get a guess" />
      <PromptPanel p={p} cot={false} />
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={17} anchor="middle" tone="muted">The exemplar only shows the answer, so the model jumps straight to one. From the paper's Figure 1.</Txt></In>
    </g>
  )
}

function ChainOfThought({ p }: Frame) {
  return (
    <g>
      <SceneHead p={p} kicker="Chain-of-thought prompting" title="Show the working, and the model works it out" />
      <PromptPanel p={p} cot={true} />
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={17} anchor="middle" tone="muted">Same model, same question. The only change is the reasoning (green) inside the exemplar.</Txt></In>
    </g>
  )
}

function WhyItHelps({ p }: Frame) {
  const cards: [string, string, Tone][] = [
    ['Decomposition', 'A multi-step problem becomes a few one-step problems.', 'b'],
    ['More compute where needed', 'Each token is one more forward pass. Harder problems get longer chains.', 'c'],
    ['A window into the model', 'You can see where reasoning went wrong. Not a full account, though.', 'd'],
    ['No training', 'An off-the-shelf model and a few examples in the prompt.', 'accent'],
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Why it might help" title="Four properties the paper argues for" />
      {cards.map(([h, b, tone], i) => (
        <In key={h} t={stagger(p, i, 4, 0.06, 0.66, 0.4)}>
          <Box x={60 + (i % 2) * 430} y={110 + Math.floor(i / 2) * 175} w={410} h={155} tone={tone} fill={0.08} />
          <Txt x={84 + (i % 2) * 430} y={148 + Math.floor(i / 2) * 175} size={22} weight={650} tone={tone}>{h}</Txt>
          <foreignObject x={84 + (i % 2) * 430} y={170 + Math.floor(i / 2) * 175} width={370} height={84}>
            <p className="pv-fo">{b}</p>
          </foreignObject>
        </In>
      ))}
      <In t={io(p, 0.8, 0.94)}><Txt x={480} y={480} size={17} anchor="middle" tone="muted">Which of these actually matters? The ablations later test the first two directly.</Txt></In>
    </g>
  )
}

function Emergence({ p }: Frame) {
  const pw = 250, gap = 50, left = 75, base = 430, top = 140, max = 60
  const y = (v: number) => base - (v / max) * (base - top)
  const tStd = io(p, 0.1, 0.35), tCot = io(p, 0.4, 0.72)
  return (
    <g>
      <SceneHead p={p} kicker="The key result" title="It only works in big models: an emergent ability" />
      <Txt x={left} y={106} size={14} tone="muted">GSM8K solve rate (%) vs model size (billions of parameters, log scale). Table 2.</Txt>
      {FAMILIES.map((f, k) => {
        const x0 = left + k * (pw + gap), x1 = x0 + pw
        const lo = Math.log(f.pts[0].s), hi = Math.log(f.pts[f.pts.length - 1].s)
        const xs = (s: number) => x0 + 22 + ((Math.log(s) - lo) / (hi - lo)) * (pw - 44)
        const line = (key: 'std' | 'cot') => 'M' + f.pts.map(q => `${xs(q.s)},${y(q[key])}`).join(' L')
        const last = f.pts[f.pts.length - 1]
        return (
          <g key={f.name}>
            {[0, 20, 40, 60].map(v => <line key={v} x1={x0} x2={x1} y1={y(v)} y2={y(v)} stroke={col('rule')} strokeWidth={1} />)}
            {k === 0 && [0, 20, 40, 60].map(v => <Txt key={v} x={x0 - 8} y={y(v)} size={13} anchor="end" tone="muted" mono>{v}</Txt>)}
            <Txt x={(x0 + x1) / 2} y={top - 10} size={18} anchor="middle" weight={600}>{f.name}</Txt>
            {f.ticks.map((s, i) => <Txt key={s} x={xs(s)} y={base + 18} size={13} anchor="middle" tone="muted" mono>{f.tickLabels[i]}</Txt>)}
            <line x1={x0} x2={x1} y1={y(55)} y2={y(55)} stroke={col('b')} strokeWidth={1.6} strokeDasharray="6 5" opacity={io(p, 0.05, 0.12)} />
            <Path d={line('std')} draw={tStd} tone="muted" width={2.5} />
            <Path d={line('cot')} draw={tCot} tone="accent" width={3} />
            {f.pts.map(q => (
              <g key={q.s}>
                {tStd > 0.95 && <circle cx={xs(q.s)} cy={y(q.std)} r={4} fill={col('muted')} />}
                {tCot > 0.95 && <circle cx={xs(q.s)} cy={y(q.cot)} r={5} fill={col('accent')} />}
              </g>
            ))}
            <In t={io(p, 0.3, 0.38)}><Txt x={xs(last.s)} y={y(last.std) + 17} size={14} anchor="middle" mono tone="muted">{last.std.toFixed(1)}</Txt></In>
            <In t={io(p, 0.68, 0.76)}><Txt x={xs(last.s)} y={y(last.cot) - 18} size={15} anchor="middle" mono tone="accent" weight={650}>{last.cot.toFixed(1)}</Txt></In>
          </g>
        )
      })}
      <g opacity={io(p, 0.05, 0.12)}><Txt x={left + 4} y={y(55) - 14} size={13} tone="b">prior supervised best (55)</Txt></g>
      <In t={io(p, 0.1, 0.2)}>
        <line x1={600} x2={626} y1={470} y2={470} stroke={col('muted')} strokeWidth={2.5} /><Txt x={634} y={470} size={14} tone="muted">standard prompting</Txt>
        <line x1={780} x2={806} y1={470} y2={470} stroke={col('accent')} strokeWidth={3} /><Txt x={814} y={470} size={14} tone="accent">chain of thought</Txt>
      </In>
      <In t={io(p, 0.76, 0.86)}><Txt x={left} y={470} size={15} tone="ink">Small models: the gold line sits at or below grey.</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={510} size={17} anchor="middle" tone="muted">Gains appear only around 100B parameters. Below that, chain of thought doesn't help, and often hurts.</Txt></In>
    </g>
  )
}

function FluentButWrong({ p }: Frame) {
  const rows = [
    { l: 'LaMDA 420M', std: 2.6, cot: 0.4 },
    { l: 'GPT-3 6.7B', std: 4.0, cot: 2.4 },
    { l: 'PaLM 8B', std: 4.9, cot: 4.1 },
  ]
  const grow = io(p, 0.08, 0.3), sc = 50
  const dots = (x: number, y: number, n: number, split: number, a: Tone, b: Tone, t: number) => (
    <g>
      {Array.from({ length: n }, (_, i) => {
        const cx = x + (i % 10) * 20, cy = y + Math.floor(i / 10) * 20
        return <circle key={i} cx={cx} cy={cy} r={7} fill={col(i < split ? a : b)} fillOpacity={0.8} opacity={seg(t * n, i, i + 1)} />
      })}
    </g>
  )
  const t1 = seg(p, 0.42, 0.58), t2 = seg(p, 0.62, 0.78)
  return (
    <g>
      <SceneHead p={p} kicker="Why size matters" title="Small models write fluent chains that don't add up" />
      <Txt x={48} y={118} size={15} tone="muted">GSM8K (%), small models (Table 2)</Txt>
      {rows.map((r, i) => {
        const y = 160 + i * 92
        return (
          <g key={r.l}>
            <Txt x={48} y={y} size={16} weight={600}>{r.l}</Txt>
            <rect x={48} y={y + 16} width={r.std * sc * grow} height={20} rx={3} fill={col('muted')} fillOpacity={0.75} />
            <rect x={48} y={y + 42} width={r.cot * sc * grow} height={20} rx={3} fill={col('accent')} fillOpacity={0.85} />
            {grow > 0.6 && <Txt x={56 + r.std * sc * grow} y={y + 26} size={14} mono tone="muted">{r.std.toFixed(1)} standard</Txt>}
            {grow > 0.6 && <Txt x={56 + r.cot * sc * grow} y={y + 52} size={14} mono tone="accent">{r.cot.toFixed(1)} CoT</Txt>}
          </g>
        )
      })}
      <line x1={505} x2={505} y1={110} y2={460} stroke={col('rule')} />
      <In t={io(p, 0.36, 0.44)}>
        <Txt x={540} y={118} size={15} tone="muted">LaMDA 137B, hand-checked chains (Section 3.2)</Txt>
        <Txt x={540} y={150} size={17} weight={600}>50 right answers</Txt>
      </In>
      {dots(548, 178, 50, 48, 'c', 'accent', t1)}
      <In t={io(p, 0.55, 0.62)}>
        <Txt x={752} y={188} size={14} tone="c">48 sound chains</Txt>
        <Txt x={752} y={210} size={14} tone="accent">2 right by luck</Txt>
      </In>
      <In t={io(p, 0.6, 0.66)}><Txt x={540} y={305} size={17} weight={600}>50 wrong answers</Txt></In>
      {dots(548, 333, 50, 23, 'b', 'd', t2)}
      <In t={io(p, 0.76, 0.84)}>
        <Txt x={752} y={340} size={14} tone="b">46% almost right:</Txt>
        <Txt x={752} y={360} size={13} tone="muted">a slip in arithmetic,</Txt>
        <Txt x={752} y={378} size={13} tone="muted">symbols, or one missing step</Txt>
        <Txt x={752} y={410} size={14} tone="d">54% major errors</Txt>
        <Txt x={752} y={430} size={13} tone="muted">in understanding or coherence</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={505} size={17} anchor="middle" tone="muted">Scaling PaLM from 62B to 540B fixed many missing-step and understanding errors.</Txt></In>
    </g>
  )
}

function Headline({ p }: Frame) {
  const t = io(p, 0.1, 0.5)
  const data = [
    { label: 'PaLM 540B, standard', value: 17.9, tone: 'muted' as const },
    { label: 'Fine-tuned GPT-3 175B', value: 33, tone: 'muted' as const },
    { label: 'Prior best (+ verifier)', value: 55, tone: 'b' as const },
    { label: 'PaLM 540B, chain of thought', value: 56.9, tone: 'accent' as const },
    { label: '… + external calculator', value: 58.6, tone: 'c' as const },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Results" title="PaLM 540B: 17.9% → 56.9% on GSM8K" />
      <Txt x={60} y={116} size={15} tone="muted">GSM8K solve rate (%). Figure 2 and Table 1.</Txt>
      <Bars x={40} y={140} w={670} data={data} max={60} t={t} row={56} labelW={270} />
      <In t={io(p, 0.55, 0.68)} dx={20} dy={0}>
        <Box x={710} y={140} w={220} h={130} tone="accent" fill={0.12} />
        <Txt x={820} y={182} size={40} anchor="middle" weight={650} tone="accent" mono>8</Txt>
        <Txt x={820} y={222} size={15} anchor="middle" tone="muted">exemplars in the prompt,</Txt>
        <Txt x={820} y={244} size={15} anchor="middle" tone="muted">zero fine-tuning</Txt>
      </In>
      <In t={io(p, 0.66, 0.8)} dx={20} dy={0}>
        <Box x={710} y={290} w={220} h={150} tone="c" fill={0.1} />
        <Txt x={820} y={318} size={15} anchor="middle" tone="muted">same prompt, GSM8K:</Txt>
        <Txt x={820} y={350} size={18} anchor="middle" mono tone="c">GPT-3 15.6 → 46.9</Txt>
        <Txt x={820} y={380} size={18} anchor="middle" mono tone="c">Codex 19.7 → 63.1</Txt>
        <Txt x={820} y={412} size={13} anchor="middle" tone="muted">(GPT-3 = text-davinci-002)</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={505} size={17} anchor="middle" tone="muted">A prompt beat a model fine-tuned on the task's training set, plus a trained verifier.</Txt></In>
    </g>
  )
}

function Ablations({ p }: Frame) {
  const rows: { name: string; ex: Run[]; v: number; tone: Tone }[] = [
    { name: 'Standard prompting', ex: [{ t: 'A: The answer is 9.' }], v: 6.5, tone: 'muted' },
    { name: 'Equation only', ex: [{ t: 'A:' }, { t: '23 - 20 + 6 = 9.', tone: 'b' }, { t: 'The answer is 9.' }], v: 5.4, tone: 'b' },
    { name: 'Variable compute only', ex: [{ t: 'A:' }, { t: '. . . . . . . . . . . . .', tone: 'b' }, { t: 'The answer is 9.' }], v: 6.4, tone: 'b' },
    { name: 'Reasoning after answer', ex: [{ t: 'A: The answer is 9.' }, { t: 'They used 20 of 23, bought 6.', tone: 'b' }], v: 6.1, tone: 'b' },
    { name: 'Chain of thought', ex: [{ t: 'A:' }, { t: 'They had 23 - 20 = 3. 3 + 6 = 9.', tone: 'c' }, { t: 'The answer is 9.' }], v: 14.3, tone: 'accent' },
  ]
  const bx = 600, sc = 18, rh = 70, y0 = 128
  return (
    <g>
      <SceneHead p={p} kicker="Ablations" title="Is it the equation, the extra tokens, or the reasoning?" />
      <Txt x={bx} y={110} size={14} tone="muted">GSM8K (%), LaMDA 137B, Table 6</Txt>
      {rows.map((r, i) => {
        const t = stagger(p, i, rows.length, 0.06, 0.62, 0.45)
        const y = y0 + i * rh
        return (
          <In key={r.name} t={t}>
            <Txt x={48} y={y + 12} size={17} weight={600} tone={i === rows.length - 1 ? 'accent' : 'ink'}>{r.name}</Txt>
            <Para x={48} y={y + 38} runs={r.ex} width={520} size={14} />
            <rect x={bx} y={y + 10} width={r.v * sc * t} height={26} rx={4} fill={col(r.tone)} fillOpacity={0.85} />
            <Txt x={bx + r.v * sc * t + 10} y={y + 23} size={16} mono>{r.v.toFixed(1)}</Txt>
          </In>
        )
      })}
      <line x1={bx + 6.5 * sc} x2={bx + 6.5 * sc} y1={y0} y2={y0 + 5 * rh - 20} stroke={col('muted')} strokeDasharray="4 4" opacity={io(p, 0.62, 0.7)} />
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={505} size={16} anchor="middle" tone="muted">Output formats illustrated on the apples question. Only natural-language steps before the answer help.</Txt></In>
    </g>
  )
}

function Robustness({ p }: Frame) {
  const t = io(p, 0.08, 0.5)
  const data = [
    { label: 'Standard prompting', value: 6.5, tone: 'muted' as const },
    { label: 'CoT, annotator A', value: 14.3, tone: 'accent' as const },
    { label: 'CoT, annotator B', value: 15.5, tone: 'accent' as const },
    { label: 'CoT, annotator C', value: 17.6, tone: 'accent' as const },
    { label: 'CoT, A concise style', value: 11.1, tone: 'accent' as const },
    { label: 'GSM8K exemplars, set α', value: 12.6, tone: 'c' as const },
    { label: 'GSM8K exemplars, set β', value: 12.7, tone: 'c' as const },
    { label: 'GSM8K exemplars, set γ', value: 12.6, tone: 'c' as const },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Robustness" title="Different writers, different exemplars: still works" />
      <Txt x={60} y={110} size={14} tone="muted">GSM8K (%), LaMDA 137B, Table 6</Txt>
      <Bars x={40} y={126} w={600} data={data} max={20} t={t} row={42} labelW={250} />
      <In t={io(p, 0.55, 0.7)} dx={20} dy={0}>
        <Box x={640} y={130} w={290} h={300} tone="d" fill={0.07} />
        <Txt x={660} y={162} size={18} weight={650} tone="d">But wording still matters</Txt>
        <Lines x={660} y={196} size={15} tone="muted" lines={['Coin flip task, LaMDA 137B (Table 7):']} />
        <Txt x={660} y={236} size={18} mono>annotator A  99.6%</Txt>
        <Txt x={660} y={266} size={18} mono>annotator C  71.4%</Txt>
        <Txt x={660} y={296} size={18} mono tone="muted">standard     50.0%</Txt>
        <Lines x={660} y={338} size={15} tone="muted" lines={['Every set beats the baseline,', 'but by very different margins.', 'Test your own exemplars.']} />
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={505} size={17} anchor="middle" tone="muted">Chains by three co-authors, or by GSM8K's crowd workers: every set clearly beats 6.5.</Txt></In>
    </g>
  )
}

function Commonsense({ p }: Frame) {
  const rows = [
    { l: 'CSQA', std: 78.1, cot: 79.9 },
    { l: 'StrategyQA', std: 68.6, cot: 77.8, mark: 69.4, ml: 'prior best' },
    { l: 'Date', std: 49.0, cot: 65.3 },
    { l: 'Sports', std: 80.5, cot: 95.4, mark: 84, ml: 'sports fan' },
    { l: 'SayCan', std: 80.8, cot: 91.7 },
  ]
  const x0 = 175, sc = 4.0, rh = 66, y0 = 130
  const grow = io(p, 0.1, 0.5)
  return (
    <g>
      <SceneHead p={p} kicker="Beyond arithmetic" title="Commonsense questions improve too" />
      <Txt x={48} y={108} size={14} tone="muted">PaLM 540B, solve rate (%), Table 4</Txt>
      {rows.map((r, i) => {
        const y = y0 + i * rh
        return (
          <g key={r.l}>
            <Txt x={x0 - 14} y={y + 21} size={17} anchor="end" weight={600}>{r.l}</Txt>
            <rect x={x0} y={y} width={r.std * sc * grow} height={18} rx={3} fill={col('muted')} fillOpacity={0.75} />
            <rect x={x0} y={y + 24} width={r.cot * sc * grow} height={18} rx={3} fill={col('accent')} fillOpacity={0.85} />
            {grow > 0.7 && <Txt x={x0 + r.std * sc * grow + 8} y={y + 9} size={13} mono tone="muted">{r.std.toFixed(1)}</Txt>}
            {grow > 0.7 && <Txt x={x0 + r.cot * sc * grow + 8} y={y + 33} size={14} mono tone="accent" weight={650}>{r.cot.toFixed(1)}</Txt>}
            {r.mark && (
              <g opacity={io(p, 0.5, 0.6)}>
                <line x1={x0 + r.mark * sc} x2={x0 + r.mark * sc} y1={y + 20} y2={y + 48} stroke={col('b')} strokeWidth={2} strokeDasharray="4 3" />
                <Txt x={x0 + r.mark * sc} y={y + 56} size={12.5} anchor="middle" tone="b" mono>{r.ml} {r.mark}</Txt>
              </g>
            )}
          </g>
        )
      })}
      <In t={io(p, 0.04, 0.12)}>
        <rect x={x0} y={460} width={14} height={10} fill={col('muted')} fillOpacity={0.75} /><Txt x={x0 + 20} y={465} size={14} tone="muted">standard</Txt>
        <rect x={x0 + 110} y={460} width={14} height={10} fill={col('accent')} /><Txt x={x0 + 130} y={465} size={14} tone="accent">chain of thought</Txt>
      </In>
      <In t={io(p, 0.58, 0.72)} dx={16} dy={0}>
        <Box x={690} y={120} w={250} h={330} tone="c" fill={0.06} />
        <Txt x={706} y={144} size={13} tone="c" mono>STRATEGYQA EXEMPLAR</Txt>
        <Para x={706} y={174} width={222} size={13} runs={[{ t: 'Q: Yes or no: Would a pear sink in water?' }]} />
        <Para x={706} y={232} width={222} size={13} runs={[{ t: 'A:' }, { t: 'The density of a pear is about 0.6 g/cm^3, which is less than water. Thus, a pear would float.', tone: 'c' }, { t: 'So the answer is no.' }]} />
        <Lines x={706} y={392} size={13} tone="muted" lines={['Facts first, then the', 'conclusion. (Figure 3)']} />
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={508} size={17} anchor="middle" tone="muted">Big gains on multi-hop questions, almost none on CSQA.</Txt></In>
    </g>
  )
}

function Symbolic({ p }: Frame) {
  const groups = [
    { name: 'Last-letter concatenation', vals: [[7.6, 99.4], [0.2, 94.8], [0.0, 63.0]], labs: ['2 words', '3 words', '4 words'] },
    { name: 'Coin flip', vals: [[98.1, 100.0], [49.3, 98.6], [54.8, 90.2]], labs: ['2 flips', '3 flips', '4 flips'] },
  ]
  const base = 440, hgt = 190
  const grow = io(p, 0.3, 0.65)
  return (
    <g>
      <SceneHead p={p} kicker="Symbolic reasoning" title="Toy tasks, and chains longer than the examples" />
      <In t={io(p, 0.04, 0.14)}>
        <Txt x={60} y={115} size={15} mono>"Lady Gaga" → y + a → <tspan fill={col('accent')}>"ya"</tspan></Txt>
        <Txt x={510} y={115} size={15} mono>Heads up. A flips. B doesn't. → <tspan fill={col('accent')}>no</tspan></Txt>
      </In>
      <In t={io(p, 0.14, 0.26)}>
        <Txt x={60} y={148} size={14} tone="muted">Exemplars only show 2 words (or 2 people). Then test on 3 and 4.</Txt>
        <Txt x={60} y={172} size={14} tone="muted">PaLM 540B, solve rate (%), Table 5</Txt>
      </In>
      {groups.map((g, k) => {
        const x0 = 70 + k * 450
        return (
          <g key={g.name}>
            <Txt x={x0} y={208} size={17} weight={600}>{g.name}</Txt>
            <line x1={x0} x2={x0 + 390} y1={base} y2={base} stroke={col('rule')} />
            <line x1={x0} x2={x0 + 390} y1={base - hgt} y2={base - hgt} stroke={col('rule')} strokeDasharray="3 4" />
            {k === 0 && <Txt x={x0 - 8} y={base - hgt} size={12.5} anchor="end" mono tone="muted">100</Txt>}
            {g.vals.map(([s, c], j) => {
              const gx = x0 + 20 + j * 130
              const hs = (s / 100) * hgt * grow, hc = (c / 100) * hgt * grow
              return (
                <g key={j}>
                  {j > 0 && <rect x={gx - 12} y={base - hgt - 8} width={112} height={hgt + 8} rx={6} fill={col('d')} fillOpacity={0.05 * io(p, 0.66, 0.74)} />}
                  <rect x={gx} y={base - hs} width={40} height={hs} rx={3} fill={col('muted')} fillOpacity={0.75} />
                  <rect x={gx + 46} y={base - hc} width={40} height={hc} rx={3} fill={col('accent')} fillOpacity={0.85} />
                  {grow > 0.8 && <Txt x={gx + 20} y={base - hs - 12} size={13} anchor="middle" mono tone="muted">{s.toFixed(1)}</Txt>}
                  {grow > 0.8 && <Txt x={gx + 66} y={base - hc - 12} size={13} anchor="middle" mono tone="accent">{c.toFixed(1)}</Txt>}
                  <Txt x={gx + 43} y={base + 16} size={13.5} anchor="middle" tone={j > 0 ? 'd' : 'muted'}>{g.labs[j]}{j > 0 ? ' (longer)' : ''}</Txt>
                </g>
              )
            })}
          </g>
        )
      })}
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={500} size={17} anchor="middle" tone="muted">Grey: standard. Gold: chain of thought, which carries the steps to inputs longer than any example.</Txt></In>
    </g>
  )
}

function Limits({ p }: Frame) {
  const lim = [
    ['Is it really reasoning?', 'Mimicking a human thought process is not proof.'],
    ['No guarantee the chain is right', 'Wrong chains can still land on right answers.'],
    ['Annotation cost', 'Cheap for 8 exemplars, costly for fine-tuning data.'],
    ['Only at large scale', 'Expensive to serve in real applications.'],
  ]
  const later = [
    ['Zero-shot CoT', 'Kojima et al., 2022: no exemplars, just', '"Let\'s think step by step."'],
    ['Self-consistency', 'Wang et al., 2022: sample many chains,', 'take the majority final answer.'],
    ['Reasoning models', 'OpenAI o1 (2024), DeepSeek-R1 (2025):', 'trained with RL to think before answering.'],
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Limits, and what came next" title="What the paper admits, and what followed" />
      <In t={io(p, 0.03, 0.1)}><Txt x={48} y={112} size={14} tone="d" mono>THE PAPER'S OWN LIMITATIONS</Txt></In>
      {lim.map(([h, b], i) => (
        <In key={h} t={stagger(p, i, 4, 0.06, 0.45, 0.4)}>
          <Txt x={48} y={150 + i * 82} size={18} weight={600}>{h}</Txt>
          <Txt x={48} y={176 + i * 82} size={15} tone="muted">{b}</Txt>
        </In>
      ))}
      <line x1={480} x2={480} y1={100} y2={460} stroke={col('rule')} opacity={io(p, 0.45, 0.5)} />
      <In t={io(p, 0.48, 0.55)}><Txt x={510} y={112} size={14} tone="c" mono>LATER WORK (NOT IN THIS PAPER)</Txt></In>
      {later.map(([h, a, b], i) => (
        <In key={h} t={stagger(p, i, 3, 0.52, 0.85, 0.4)}>
          <Txt x={510} y={152 + i * 104} size={18} weight={600} tone="c">{h}</Txt>
          <Txt x={510} y={178 + i * 104} size={15} tone="muted">{a}</Txt>
          <Txt x={510} y={200 + i * 104} size={15} tone="muted">{b}</Txt>
        </In>
      ))}
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={505} size={17} anchor="middle" tone="muted">The idea moved from the prompt into the training: today's models write the chain by default.</Txt></In>
    </g>
  )
}

function Takeaways({ p }: Frame) {
  const cards: [string, string, Tone][] = [
    ['Use it for multi-step work', 'Maths, multi-hop questions, planning. Skip it for lookups and one-step tasks.', 'accent'],
    ['Reasoning tokens cost', 'Every step is an output token: you pay for it and wait for it.', 'b'],
    ['Parse only the final answer', 'Ask for "The answer is …" in a fixed format, and extract just that.', 'c'],
    ['The trace is not proof', 'A clean chain can sit on a wrong answer, and the reverse. Check results.', 'd'],
  ]
  return (
    <g>
      <SceneHead p={p} kicker="What it means for you" title="Four things to remember" />
      {cards.map(([h, b, tone], i) => (
        <In key={h} t={stagger(p, i, 4, 0.05, 0.6, 0.4)}>
          <Box x={60 + (i % 2) * 430} y={110 + Math.floor(i / 2) * 170} w={410} h={150} tone={tone} fill={0.08} />
          <Txt x={84 + (i % 2) * 430} y={148 + Math.floor(i / 2) * 170} size={22} weight={650} tone={tone}>{h}</Txt>
          <foreignObject x={84 + (i % 2) * 430} y={168 + Math.floor(i / 2) * 170} width={370} height={84}>
            <p className="pv-fo">{b}</p>
          </foreignObject>
        </In>
      ))}
      <In t={io(p, 0.75, 0.9)}><Txt x={480} y={480} size={18} anchor="middle" tone="muted">That's the last of the ten papers. The index shows how they fit together.</Txt></In>
    </g>
  )
}

// ---------- module ----------

const scenes: Scene[] = [
  { title: 'Title', View: Intro, ms: 6500, say: 'Chain-of-thought prompting, from Google Brain in 2022. Show a large model a few worked examples, and it starts writing out its own reasoning, which makes it much better at multi-step problems.' },
  { title: 'The problem', View: Problem, say: 'Bigger models got better at many things, but not at multi-step maths. On grade-school word problems, PaLM goes from 8 to 540 billion parameters and still solves under 18 percent. Two ideas existed: train on worked solutions, which needs lots of labelled data, or few-shot prompting, which needs none but is weak at reasoning. This paper combines them.' },
  { title: 'Standard prompting', View: Standard, say: 'This is the paper\'s first figure. A standard few-shot prompt shows a question and its answer: Roger has five tennis balls, buys two cans of three, the answer is 11. Then a new question about cafeteria apples. The model answers 27. The right answer is 9.' },
  { title: 'Chain of thought', View: ChainOfThought, say: 'Now the same exemplar includes the working: Roger started with 5 balls, 2 cans of 3 is 6, 5 plus 6 is 11. Given the same apples question, the model copies that style. 23 minus 20 is 3, plus 6 is 9. Correct.' },
  { title: 'Why it might help', View: WhyItHelps, say: 'The paper gives four reasons. The problem is split into steps. Each extra token is extra computation, so harder problems get more of it. The chain lets you see where reasoning went wrong. And it needs no training at all, just an off-the-shelf model.' },
  { title: 'Emergence with scale', View: Emergence, say: 'The central result. Grey is standard prompting, gold is chain of thought, on GSM8K, for three model families. For small models, chain of thought does nothing or makes things worse. Only around 100 billion parameters does it take off: GPT-3 reaches 46.9 percent, PaLM 540B reaches 56.9.' },
  { title: 'Fluent but wrong', View: FluentButWrong, say: 'Why do small models get worse? They produce fluent chains that don\'t make sense. The authors read LaMDA 137B\'s outputs by hand. Of 50 right answers, 48 had sound reasoning. Of 50 wrong ones, about half were nearly right, with a slipped calculation or a missing step.' },
  { title: 'The GSM8K result', View: Headline, say: 'The headline: PaLM 540B with eight chain-of-thought examples goes from 17.9 to 56.9 percent on GSM8K. That beats the previous best of 55, a GPT-3 fine-tuned on the training set plus a trained verifier. An external calculator for the arithmetic adds a little more.' },
  { title: 'Ablations', View: Ablations, say: 'Is it the steps themselves? Three ablations on LaMDA 137B. Writing only the equation doesn\'t help on GSM8K. Emitting dots to buy extra tokens doesn\'t help. Writing the reasoning after the answer doesn\'t help. Only natural-language steps before the answer double the score.' },
  { title: 'Robustness', View: Robustness, say: 'Does it depend on one person\'s writing style? Three co-authors wrote chains separately, and three sets of exemplars were taken from GSM8K\'s crowd-written solutions. Every version beats standard prompting by a wide margin. But wording still matters: on coin flips, one annotator gets 99.6 percent and another 71.4.' },
  { title: 'Commonsense', View: Commonsense, say: 'It isn\'t only maths. On commonsense tasks, PaLM 540B gains on StrategyQA, dates, sports and robot planning. On sports understanding it reaches 95.4 percent, above an unaided sports enthusiast at 84. On CSQA the gain is minimal.' },
  { title: 'Symbolic and length', View: Symbolic, say: 'Two toy tasks: join the last letters of a name, and track whether a coin is still heads up. The examples only use two words or two flips. With chain of thought, PaLM 540B handles three and four, where standard prompting collapses to near zero or to coin-toss guessing.' },
  { title: 'Limits and what came next', View: Limits, say: 'The authors list the limits themselves. Imitating reasoning is not proof of reasoning. Chains can be wrong. Annotation is costly at fine-tuning scale. And it only works in large models that are expensive to serve. Later work, not in this paper, dropped the exemplars with "let\'s think step by step", voted across many sampled chains, and trained reasoning models that think by default.' },
  { title: 'Takeaways', View: Takeaways, say: 'Four things to keep. Use chain of thought for multi-step tasks, not lookups. Reasoning tokens cost money and latency. Ask for the final answer in a fixed format and parse only that. And treat the trace as a useful hint, not proof.' },
]

export const deck = { title: 'Chain-of-Thought Prompting', subtitle: 'Reasoning from the prompt alone, scene by scene', scenes }

export const figures: PaperModule['figures'] = {
  'flat-scaling': { caption: 'With standard prompting, PaLM barely improves on GSM8K from 8B to 540B parameters (Table 2). The paper combines two older ideas instead.', ms: 8000, h: 540, View: Problem },
  'standard-prompt': { caption: 'Standard few-shot prompting, from the paper\'s Figure 1: the exemplar shows only the answer, and the model answers 27.', ms: 7000, h: 540, View: Standard },
  'cot-prompt': { caption: 'Chain-of-thought prompting, Figure 1: the exemplar includes the working (green), the model writes its own and gets 9.', ms: 9000, h: 540, View: ChainOfThought },
  'emergence': { caption: 'GSM8K solve rate vs model size (Table 2). Chain of thought (gold) only pulls ahead of standard prompting (grey) at about 100B parameters.', ms: 9000, h: 540, View: Emergence },
  'fluent-but-wrong': { caption: 'Small models get worse with chain of thought. Right: the authors\' hand check of 100 LaMDA 137B chains on GSM8K.', ms: 8000, h: 540, View: FluentButWrong },
  'ablations': { caption: 'Equation only, dots for extra compute, and reasoning after the answer all stay at the baseline (LaMDA 137B, GSM8K). Output formats are illustrative.', ms: 8000, h: 540, View: Ablations },
  'robustness': { caption: 'Chains written by different people, or taken from GSM8K, all beat standard prompting (LaMDA 137B, GSM8K, Table 6).', ms: 7500, h: 540, View: Robustness },
  'commonsense': { caption: 'PaLM 540B on five commonsense benchmarks, standard vs chain of thought (Table 4).', ms: 8000, h: 540, View: Commonsense },
  'symbolic-length': { caption: 'Exemplars show two words or two flips. Chain of thought carries PaLM 540B to longer inputs; standard prompting does not (Table 5).', ms: 8000, h: 540, View: Symbolic },
}
