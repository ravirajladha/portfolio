// Animated explainer for "Distilling the Knowledge in a Neural Network" (Hinton, Vinyals, Dean, 2015).
// Part 8 of the paper series. See src/components/paper/kit.tsx for the helpers and
// docs/paper-explainers.md for how a module is put together. Every number on screen comes
// from the paper (arXiv 1503.02531); illustrative values are marked as such.
import { useState } from 'react'
import {
  Arrow, Bars, Box, In, Path, SceneHead, Token, Txt,
  clamp, col, io, lerp, seg, softmax, stagger,
  type Frame, type PaperModule, type Scene, type Tone,
} from '../components/paper/kit'

// ---------- shared data ----------

// Illustrative teacher logits for an image of a "2" over the digits 0..9. Chosen so that at
// T = 1 they reproduce the paper's example: p(3) ≈ 10⁻⁶ and p(7) ≈ 10⁻⁹.
const Z = [-17, -16, 0, -13.8, -19, -18.5, -17.5, -20.7, -15, -19.5]
const probsAt = (T: number) => softmax(Z.map(z => z / T))

const SUP: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' }
const pow10 = (n: number) => '10' + String(n).split('').map(c => SUP[c] ?? c).join('')

/** Probability as a short label: 72%, 0.4%, or 10⁻⁶ for the tiny ones. */
const fmtP = (p: number) => {
  if (p > 0.995) return '≈1'
  if (p >= 0.01) return `${Math.round(p * 100)}%`
  if (p >= 0.001) return `${(p * 100).toFixed(1)}%`
  return pow10(Math.round(Math.log10(p)))
}

/** A hand-drawn-looking digit 2 centred on (cx, cy). */
function Two({ cx, cy, s = 1, draw = 1, tone = 'ink' }: { cx: number; cy: number; s?: number; draw?: number; tone?: Tone }) {
  const d = `M${cx - 34 * s},${cy - 30 * s} C${cx - 30 * s},${cy - 70 * s} ${cx + 38 * s},${cy - 70 * s} ${cx + 36 * s},${cy - 26 * s} `
    + `C${cx + 34 * s},${cy + 4 * s} ${cx - 20 * s},${cy + 30 * s} ${cx - 38 * s},${cy + 54 * s} L${cx + 42 * s},${cy + 52 * s}`
  return <Path d={d} draw={draw} tone={tone} width={9 * s} />
}

/** Big title for a long paper name (the kit's TitleCard is sized for shorter titles). */
function Title({ p, kicker, title, lines }: { p: number; kicker: string; title: string; lines: string[] }) {
  return (
    <g>
      <In t={io(p, 0, 0.15)}><Txt x={480} y={150} size={18} tone="accent" anchor="middle" mono>{kicker}</Txt></In>
      <In t={io(p, 0.05, 0.25)}><Txt x={480} y={222} size={40} anchor="middle" weight={650}>{title}</Txt></In>
      {lines.map((l, i) => (
        <In key={i} t={io(p, 0.2 + i * 0.1, 0.35 + i * 0.1)}><Txt x={480} y={300 + i * 40} size={22} tone="muted" anchor="middle">{l}</Txt></In>
      ))}
    </g>
  )
}

/** Vertical bars for the ten digit classes at temperature T. Baseline at y = base, bar height H. */
function DigitBars({ T, x0, base, H, gapW = 62, barW = 46, grow = 1 }: { T: number; x0: number; base: number; H: number; gapW?: number; barW?: number; grow?: number }) {
  const q = probsAt(T)
  return (
    <g>
      <line x1={x0 - 10} y1={base} x2={x0 + 9 * gapW + barW + 10} y2={base} stroke={col('rule')} strokeWidth={1.5} />
      {q.map((v, d) => {
        const h = Math.max(0, v * H * grow)
        const x = x0 + d * gapW
        const tone: Tone = d === 2 ? 'accent' : d === 3 || d === 7 ? 'b' : 'muted'
        return (
          <g key={d}>
            <rect x={x} y={base - h} width={barW} height={h} rx={3} fill={col(tone)} fillOpacity={d === 2 ? 0.85 : 0.7} />
            <Txt x={x + barW / 2} y={base - h - 14} size={14} anchor="middle" mono tone={d === 3 || d === 7 ? 'b' : 'ink'}>{fmtP(v)}</Txt>
            <Txt x={x + barW / 2} y={base + 20} size={17} anchor="middle" mono tone={d === 2 ? 'accent' : 'muted'}>{d}</Txt>
          </g>
        )
      })}
    </g>
  )
}

// ---------- scenes ----------

function Intro({ p }: Frame) {
  const shrink = io(p, 0.35, 0.8)
  return (
    <g>
      <rect x={lerp(300, 430, shrink)} y={lerp(395, 420, shrink)} width={lerp(360, 100, shrink)} height={lerp(110, 60, shrink)} rx={10}
        fill={col('accent')} fillOpacity={0.08} stroke={col('accent')} strokeOpacity={0.5} opacity={io(p, 0.25, 0.35)} />
      <In t={io(p, 0.75, 0.9)}><Txt x={480} y={450} size={15} anchor="middle" tone="accent" mono>student</Txt></In>
      <Title p={p} kicker="Hinton, Vinyals, Dean · Google · NIPS 2014 workshop" title="Distilling the Knowledge in a Neural Network"
        lines={['Train a big, slow model. Then teach a small one with its probabilities.']} />
    </g>
  )
}

function Larva({ p }: Frame) {
  const panels = [
    { x: 50, tone: 'b' as Tone, head: 'Training', sub: 'the larva: built to feed', items: ['huge, highly redundant datasets', 'no need to run in real time', 'can use huge amounts of compute', 'big ensembles, strong dropout'] },
    { x: 540, tone: 'c' as Tone, head: 'Deployment', sub: 'the adult: built to travel', items: ['a large number of users', 'strict latency limits', 'tight compute budget', 'one small model'] },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="The problem" title="Training and deployment want different models" />
      {panels.map((pn, k) => {
        const t = io(p, 0.05 + k * 0.3, 0.2 + k * 0.3)
        return (
          <In key={pn.head} t={t}>
            <Box x={pn.x} y={110} w={370} h={330} tone={pn.tone} fill={0.07} />
            <Txt x={pn.x + 26} y={150} size={26} weight={650} tone={pn.tone}>{pn.head}</Txt>
            <Txt x={pn.x + 26} y={184} size={17} tone="muted" italic>{pn.sub}</Txt>
            {pn.items.map((it, i) => (
              <In key={it} t={io(p, 0.1 + k * 0.3 + i * 0.04, 0.2 + k * 0.3 + i * 0.04)}>
                <circle cx={pn.x + 34} cy={240 + i * 48} r={4} fill={col(pn.tone)} />
                <Txt x={pn.x + 50} y={240 + i * 48} size={18}>{it}</Txt>
              </In>
            ))}
          </In>
        )
      })}
      <Arrow x1={428} y1={275} x2={532} y2={275} draw={io(p, 0.68, 0.8)} tone="accent" width={3} />
      <In t={io(p, 0.72, 0.82)}><Txt x={480} y={250} size={16} anchor="middle" tone="accent" mono>distil</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={500} size={19} anchor="middle" tone="muted">Be willing to train a cumbersome model if it learns better. Ship something small.</Txt></In>
    </g>
  )
}

function Ensemble({ p }: Frame) {
  const models = Array.from({ length: 10 }, (_, i) => i)
  const avg = io(p, 0.4, 0.5)
  const cost = io(p, 0.1, 0.45)
  const distil = io(p, 0.62, 0.76)
  return (
    <g>
      <SceneHead p={p} kicker="The problem" title="Ensembles win on accuracy and lose on cost" />
      {models.map(i => {
        const x = 60 + (i % 2) * 115, y = 115 + Math.floor(i / 2) * 60
        const t = stagger(p, i, 10, 0.05, 0.4, 0.4)
        return (
          <g key={i}>
            <In t={t}><Box x={x} y={y} w={100} h={44} label={`model ${i + 1}`} tone="b" size={15} fill={0.12} /></In>
            <Arrow x1={x + 100} y1={y + 22} x2={330} y2={290} draw={avg} tone="rule" width={1} head={false} />
          </g>
        )
      })}
      <In t={avg}><Box x={330} y={260} w={120} h={60} label="average" tone="b" size={17} /></In>
      <Arrow x1={450} y1={290} x2={500} y2={290} draw={io(p, 0.46, 0.52)} tone="b" />
      <In t={io(p, 0.48, 0.56)}><Box x={502} y={265} w={120} h={50} label="answer" tone="ink" size={17} /></In>
      <In t={io(p, 0.05, 0.15)}><Txt x={790} y={130} size={16} anchor="middle" tone="muted">inference cost per request</Txt></In>
      <In t={io(p, 0.08, 0.18)}><Txt x={790} y={185} size={52} anchor="middle" weight={650} tone="d" mono>{Math.round(lerp(1, 10, cost))}×</Txt></In>
      <In t={distil} dx={16} dy={0}>
        <Box x={680} y={300} w={220} h={90} tone="accent" fill={0.12} />
        <Txt x={790} y={330} size={20} anchor="middle" weight={600} tone="accent">distilled: 1 model</Txt>
        <Txt x={790} y={362} size={15} anchor="middle" tone="muted">most of the ensemble's gain</Txt>
      </In>
      <Arrow x1={790} y1={225} x2={790} y2={292} draw={distil} tone="accent" width={2.5} />
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={480} size={18} anchor="middle" tone="muted">Averaging many models is the simplest accuracy win in ML.</Txt></In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={510} size={18} anchor="middle" tone="muted">Distillation keeps the accuracy and pays for one model at serving time.</Txt></In>
    </g>
  )
}

function DarkKnowledge({ p }: Frame) {
  const q = probsAt(1)
  const cx = (d: number) => 300 + d * 58
  const hard = io(p, 0.1, 0.25)
  const soft = io(p, 0.35, 0.65)
  return (
    <g>
      <SceneHead p={p} kicker="The key idea" title="The wrong answers carry knowledge" />
      <In t={io(p, 0, 0.1)}>
        <Box x={60} y={115} w={170} h={170} tone="ink" fill={0.04} />
        <Two cx={145} cy={205} s={1} draw={io(p, 0.02, 0.15)} />
      </In>
      <In t={hard}>
        <Txt x={290} y={110} size={16} tone="muted">hard label</Txt>
        {q.map((_, d) => (
          <g key={d}>
            <rect x={cx(d)} y={125} width={46} height={36} rx={5} fill={col(d === 2 ? 'accent' : 'rule')} fillOpacity={d === 2 ? 0.8 : 0.25} />
            <Txt x={cx(d) + 23} y={143} size={16} anchor="middle" mono tone={d === 2 ? 'ink' : 'muted'}>{d === 2 ? 1 : 0}</Txt>
          </g>
        ))}
      </In>
      <In t={io(p, 0.3, 0.4)}><Txt x={290} y={196} size={16} tone="muted">teacher's probabilities (log scale)</Txt></In>
      <line x1={290} y1={420} x2={cx(9) + 56} y2={420} stroke={col('rule')} strokeWidth={1.5} opacity={io(p, 0.3, 0.4)} />
      {q.map((v, d) => {
        const h = ((Math.log10(v) + 10) / 10) * 180 * soft
        const tone: Tone = d === 2 ? 'accent' : d === 3 || d === 7 ? 'b' : 'muted'
        return (
          <g key={d} opacity={io(p, 0.3, 0.4)}>
            <rect x={cx(d)} y={420 - h} width={46} height={Math.max(0, h)} rx={3} fill={col(tone)} fillOpacity={0.75} />
            {soft > 0.8 && <Txt x={cx(d) + 23} y={420 - h - 13} size={14} anchor="middle" mono tone={d === 3 || d === 7 ? 'b' : 'muted'}>{fmtP(v)}</Txt>}
            <Txt x={cx(d) + 23} y={440} size={16} anchor="middle" mono tone={d === 2 ? 'accent' : 'muted'}>{d}</Txt>
          </g>
        )
      })}
      <In t={io(p, 0.68, 0.8)} dx={-12} dy={0}>
        <Txt x={60} y={325} size={17} tone="b">"a bit like a 3,</Txt>
        <Txt x={60} y={350} size={17} tone="b">much less like a 7"</Txt>
        <Txt x={60} y={390} size={15} tone="muted">Another 2 may get</Txt>
        <Txt x={60} y={412} size={15} tone="muted">it the other way round.</Txt>
      </In>
      <In t={io(p, 0.7, 0.8)}><Txt x={290} y={468} size={13} tone="muted">Illustrative, except p(3) = 10⁻⁶ and p(7) = 10⁻⁹, the paper's own example.</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={510} size={18} anchor="middle" tone="muted">This "dark knowledge" says which 2s look like 3s. A hard label throws it away.</Txt></In>
    </g>
  )
}

function Temperature({ p }: Frame) {
  const T = Math.pow(20, io(p, 0.15, 0.8))
  const notes = [
    { at: 1, text: 'T = 1: looks one-hot' },
    { at: 3.5, text: 'T ≈ 4: 3 and 8 appear' },
    { at: 12, text: 'T = 20: nearly flat' },
  ]
  const cur = T < 3 ? 0 : T < 12 ? 1 : 2
  return (
    <g>
      <SceneHead p={p} kicker="The mechanism" title="Raise the temperature to soften the softmax" />
      <In t={io(p, 0.02, 0.12)}><Txt x={48} y={118} size={20} mono>qᵢ = exp(zᵢ / T) / Σⱼ exp(zⱼ / T)</Txt></In>
      <In t={io(p, 0.04, 0.14)}><DigitBars T={T} x0={80} base={430} H={250} /></In>
      <In t={io(p, 0.05, 0.15)} dx={16} dy={0}>
        <Txt x={830} y={170} size={16} anchor="middle" tone="muted">temperature</Txt>
        <Txt x={830} y={215} size={46} anchor="middle" weight={650} tone="accent" mono>{`T = ${T < 9.95 ? T.toFixed(1) : Math.round(T)}`}</Txt>
        {notes.map((n, i) => (
          <Txt key={i} x={720} y={290 + i * 36} size={16} tone={i === cur ? 'accent' : 'muted'} weight={i === cur ? 600 : 400}>{n.text}</Txt>
        ))}
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={505} size={18} anchor="middle" tone="muted">Same logits, divided by T. The small probabilities become big enough to learn from.</Txt></In>
    </g>
  )
}

function Objective({ p }: Frame) {
  const t = (a: number) => io(p, a, a + 0.1)
  return (
    <g>
      <SceneHead p={p} kicker="The mechanism" title="Two losses: soft targets at T, true labels at T = 1" />
      <In t={t(0.02)}><Box x={36} y={245} w={120} h={64} label="input x" sub="transfer set" tone="ink" size={17} /></In>
      <Arrow x1={156} y1={265} x2={214} y2={160} draw={t(0.08)} />
      <Arrow x1={156} y1={290} x2={214} y2={365} draw={t(0.08)} />
      <In t={t(0.1)}><Box x={216} y={120} w={190} h={74} label="Teacher" sub="big or ensemble, frozen" tone="a" size={20} /></In>
      <In t={t(0.16)}><Box x={216} y={330} w={190} h={74} label="Student" sub="small, being trained" tone="b" size={20} /></In>
      <Arrow x1={406} y1={157} x2={446} y2={157} draw={t(0.22)} tone="a" />
      <In t={t(0.24)}><Box x={448} y={130} w={180} h={54} label="softmax(v / T)" tone="a" size={16} mono /></In>
      <In t={t(0.28)}><Txt x={538} y={206} size={15} anchor="middle" tone="a">soft targets p</Txt></In>
      <Arrow x1={406} y1={355} x2={446} y2={318} draw={t(0.34)} tone="b" />
      <Arrow x1={406} y1={380} x2={446} y2={418} draw={t(0.34)} tone="b" />
      <In t={t(0.36)}>
        <Box x={448} y={292} w={180} h={52} label="softmax(z / T)" tone="b" size={16} mono />
        <Box x={448} y={392} w={180} h={52} label="softmax(z)" tone="b" size={16} mono />
        <Txt x={538} y={460} size={14} anchor="middle" tone="muted" mono>T = 1</Txt>
      </In>
      <Arrow x1={628} y1={170} x2={690} y2={218} draw={t(0.46)} tone="accent" />
      <Arrow x1={628} y1={310} x2={690} y2={258} draw={t(0.46)} tone="accent" />
      <In t={t(0.5)}><Box x={692} y={196} w={230} h={80} label="Soft loss" sub="cross-entropy at T, × T²" tone="accent" size={20} fill={0.14} /></In>
      <In t={t(0.58)}><Token x={752} y={306} w={110} h={34} text="label y" tone="c" size={15} /></In>
      <Arrow x1={807} y1={340} x2={807} y2={380} draw={t(0.6)} tone="c" />
      <Arrow x1={628} y1={418} x2={690} y2={418} draw={t(0.6)} tone="c" />
      <In t={t(0.62)}><Box x={692} y={382} w={230} h={74} label="Hard loss" sub="cross-entropy, lower weight" tone="c" size={20} fill={0.12} /></In>
      <In t={t(0.74)}><Txt x={480} y={492} size={19} anchor="middle" mono tone="accent">loss = T² · CE(p, q_T) + w · CE(y, q₁)</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={522} size={16} anchor="middle" tone="muted">Both losses use the same student logits z. After training, the student runs at T = 1.</Txt></In>
    </g>
  )
}

function TSquared({ p }: Frame) {
  const x0 = 100, x1 = 560, yb = 420, yt = 150
  const X = (T: number) => x0 + ((T - 1) / 19) * (x1 - x0)
  const Y = (v: number) => yb - v * (yb - yt)
  const curve = Array.from({ length: 96 }, (_, k) => { const T = 1 + (k / 95) * 19; return `${X(T)},${Y(1 / (T * T))}` })
  const raw = io(p, 0.15, 0.45)
  const fixed = io(p, 0.55, 0.75)
  return (
    <g>
      <SceneHead p={p} kicker="The mechanism" title="Why the soft loss is multiplied by T²" />
      <In t={io(p, 0.02, 0.12)}>
        <line x1={x0} y1={yb} x2={x1 + 10} y2={yb} stroke={col('rule')} strokeWidth={1.5} />
        <line x1={x0} y1={yb} x2={x0} y2={yt - 20} stroke={col('rule')} strokeWidth={1.5} />
        {[1, 5, 10, 15, 20].map(T => <Txt key={T} x={X(T)} y={yb + 20} size={14} anchor="middle" mono tone="muted">{T}</Txt>)}
        <Txt x={x1 + 20} y={yb} size={16} mono tone="muted">T</Txt>
        <Txt x={x0 - 12} y={yt - 32} size={14} tone="muted">gradient size (relative)</Txt>
      </In>
      <Path d={'M' + curve.join(' L')} draw={raw} tone="b" width={3} />
      <In t={io(p, 0.35, 0.45)}><Txt x={X(3.4)} y={Y(0.3)} size={16} tone="b">soft loss alone: ∝ 1/T²</Txt></In>
      <Path d={`M${X(1)},${Y(1)} L${X(20)},${Y(1)}`} draw={fixed} tone="accent" width={3} />
      <In t={io(p, 0.68, 0.78)}><Txt x={X(20)} y={Y(1) - 18} size={16} anchor="end" tone="accent">soft loss × T²: steady</Txt></In>
      <Path d={`M${X(1)},${Y(0.55)} L${X(20)},${Y(0.55)}`} draw={io(p, 0.3, 0.5)} tone="c" width={2} dashed />
      <In t={io(p, 0.45, 0.55)}><Txt x={X(20)} y={Y(0.55) - 16} size={15} anchor="end" tone="c">hard loss (no T)</Txt></In>
      <In t={io(p, 0.1, 0.25)} dx={16} dy={0}>
        <Txt x={620} y={150} size={16} tone="muted">Eq. 2, gradient per logit:</Txt>
        <Txt x={620} y={186} size={20} mono>∂C/∂zᵢ = (qᵢ − pᵢ) / T</Txt>
        <Txt x={620} y={236} size={16}>One 1/T is outside.</Txt>
        <Txt x={620} y={262} size={16}>The gap q − p also shrinks</Txt>
        <Txt x={620} y={288} size={16}>about like 1/T as T grows.</Txt>
      </In>
      <In t={io(p, 0.6, 0.72)} dx={16} dy={0}>
        <Txt x={620} y={340} size={16} tone="accent">So multiply by T² and the</Txt>
        <Txt x={620} y={366} size={16} tone="accent">soft-to-hard balance holds</Txt>
        <Txt x={620} y={392} size={16} tone="accent">when you change T.</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={500} size={18} anchor="middle" tone="muted">Without T², raising the temperature quietly turns the soft loss down.</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={526} size={13} anchor="middle" tone="muted">Curves are the scaling law, not measured values.</Txt></In>
    </g>
  )
}

function LogitMatching({ p }: Frame) {
  // illustrative logits for 6 classes, teacher v and student z
  const v = [6, 2, 0.5, -1, -7, -9.5]
  const z = [5, 2.6, -0.2, -2, -4.5, -12]
  const Y = (l: number) => 270 - l * 17
  const lowT = io(p, 0.58, 0.72)
  return (
    <g>
      <SceneHead p={p} kicker="The mechanism" title="At high T, distillation is just matching logits" />
      <In t={io(p, 0.02, 0.12)}>
        <Txt x={150} y={118} size={16} anchor="middle" tone="a">teacher v</Txt>
        <Txt x={330} y={118} size={16} anchor="middle" tone="b">student z</Txt>
        <line x1={110} y1={Y(0)} x2={370} y2={Y(0)} stroke={col('rule')} strokeDasharray="4 4" />
        <Txt x={100} y={Y(0)} size={13} anchor="end" mono tone="muted">0</Txt>
      </In>
      {v.map((vi, i) => {
        const neg = vi < -5
        const springO = io(p, 0.25 + i * 0.03, 0.35 + i * 0.03) * (neg ? lerp(1, 0.15, lowT) : 1)
        return (
          <g key={i}>
            <In t={io(p, 0.05 + i * 0.02, 0.15 + i * 0.02)}>
              <circle cx={150} cy={Y(vi)} r={8} fill={col('a')} />
              <circle cx={330} cy={Y(z[i])} r={8} fill={col('b')} />
            </In>
            <line x1={158} y1={Y(vi)} x2={322} y2={Y(z[i])} stroke={col('accent')} strokeWidth={neg ? 2.5 : 2.5} opacity={springO} strokeDasharray={neg && lowT > 0.5 ? '5 5' : undefined} />
          </g>
        )
      })}
      <In t={lowT}><Txt x={240} y={Y(-11.2) + 22} size={14} anchor="middle" tone="muted">lower T: ignored</Txt></In>
      <In t={io(p, 0.25, 0.4)} dx={16} dy={0}>
        <Txt x={460} y={130} size={16} tone="muted">Eq. 4, T large, logits zero-meaned:</Txt>
        <Txt x={460} y={168} size={21} mono tone="accent">∂C/∂zᵢ ≈ (zᵢ − vᵢ) / (N T²)</Txt>
        <Txt x={460} y={208} size={17}>That is the gradient of ½(zᵢ − vᵢ)²:</Txt>
        <Txt x={460} y={234} size={17}>Caruana's logit matching is a special case.</Txt>
      </In>
      <In t={io(p, 0.58, 0.7)} dx={16} dy={0}>
        <Txt x={460} y={290} size={17}>Lower T pays little attention to very</Txt>
        <Txt x={460} y={316} size={17}>negative logits, which can be noisy.</Txt>
      </In>
      <In t={io(p, 0.72, 0.84)} dx={16} dy={0}>
        <Txt x={460} y={366} size={16} tone="muted">MNIST students:</Txt>
        <Txt x={460} y={394} size={16}>300+ units per layer: any T above 8 is similar</Txt>
        <Txt x={460} y={420} size={16}>30 units per layer: T from 2.5 to 4 works best</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={505} size={18} anchor="middle" tone="muted">A tiny student does better when it ignores the teacher's noisiest logits.</Txt></In>
    </g>
  )
}

function Mnist({ p }: Frame) {
  const t = io(p, 0.15, 0.55)
  const data = [
    { label: 'Big net (teacher)', value: 67, tone: 'a' as Tone },
    { label: 'Small net, hard labels', value: 146, tone: 'muted' as Tone },
    { label: 'Small net, distilled', value: 74, tone: 'accent' as Tone },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Results" title="MNIST: the small net nearly matches the big one" />
      <In t={io(p, 0.02, 0.12)}><Txt x={60} y={118} size={17} tone="muted">Test errors (fewer is better)</Txt></In>
      <Bars x={30} y={140} w={640} data={data} max={150} t={t} row={58} labelW={230} />
      <In t={io(p, 0.45, 0.6)}>
        <Txt x={60} y={340} size={16} tone="muted">Teacher: 2 × 1200 ReLU units, dropout and weight constraints,</Txt>
        <Txt x={60} y={364} size={16} tone="muted">inputs jittered by up to two pixels.</Txt>
        <Txt x={60} y={402} size={16} tone="muted">Student: 2 × 800 ReLU units, no regularisation except</Txt>
        <Txt x={60} y={426} size={16} tone="muted">matching the teacher's soft targets at T = 20.</Txt>
      </In>
      <In t={io(p, 0.6, 0.75)} dx={20} dy={0}>
        <Box x={700} y={140} w={220} h={150} tone="accent" fill={0.12} />
        <Txt x={810} y={190} size={44} anchor="middle" weight={650} tone="accent" mono>72 / 79</Txt>
        <Txt x={810} y={236} size={15} anchor="middle" tone="muted">errors of the gap closed</Txt>
        <Txt x={810} y={260} size={13} anchor="middle" tone="muted" mono>(146 − 74) / (146 − 67)</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={500} size={18} anchor="middle" tone="muted">The jitter was never in the transfer set, yet the student learned to generalise like it had been.</Txt></In>
    </g>
  )
}

function Mythical3({ p }: Frame) {
  const digits = Array.from({ length: 10 }, (_, d) => d)
  const strike = io(p, 0.1, 0.2)
  const c2 = io(p, 0.45, 0.6)
  return (
    <g>
      <SceneHead p={p} kicker="Results" title="A student that never saw a 3" />
      {digits.map(d => {
        const x = 230 + d * 52
        return (
          <In key={d} t={stagger(p, d, 10, 0.0, 0.1, 0.4)}>
            <Token x={x} y={100} w={42} h={40} text={String(d)} tone={d === 3 ? 'd' : 'ink'} o={d === 3 ? lerp(1, 0.45, strike) : 1} />
            {d === 3 && strike > 0 && <line x1={x - 4} y1={144} x2={lerp(x - 4, x + 46, strike)} y2={lerp(144, 96, strike)} stroke={col('d')} strokeWidth={3} />}
          </In>
        )
      })}
      <In t={io(p, 0.12, 0.22)}><Txt x={480} y={164} size={15} anchor="middle" tone="muted">transfer set: every training example except the 3s</Txt></In>
      <In t={io(p, 0.2, 0.35)}>
        <Box x={60} y={190} w={370} h={190} tone="d" fill={0.08} />
        <Txt x={245} y={222} size={18} anchor="middle" tone="d" weight={600}>As trained</Txt>
        <Txt x={245} y={272} size={46} anchor="middle" weight={650} mono>206</Txt>
        <Txt x={245} y={312} size={16} anchor="middle" tone="muted">test errors, 133 of them on</Txt>
        <Txt x={245} y={336} size={16} anchor="middle" tone="muted">the 1010 threes in the test set</Txt>
        <Txt x={245} y={360} size={15} anchor="middle" tone="muted" italic>the bias for class 3 is far too low</Txt>
      </In>
      <Arrow x1={436} y1={285} x2={524} y2={285} draw={io(p, 0.4, 0.5)} tone="accent" width={3} />
      <In t={io(p, 0.4, 0.5)}><Txt x={480} y={262} size={14} anchor="middle" tone="accent" mono>bias +3.5</Txt></In>
      <In t={c2}>
        <Box x={530} y={190} w={370} h={190} tone="accent" fill={0.1} />
        <Txt x={715} y={222} size={18} anchor="middle" tone="accent" weight={600}>3's bias raised by 3.5</Txt>
        <Txt x={715} y={272} size={46} anchor="middle" weight={650} mono>109</Txt>
        <Txt x={715} y={312} size={16} anchor="middle" tone="muted">test errors, only 14 on 3s:</Txt>
        <Txt x={715} y={340} size={20} anchor="middle" tone="accent" weight={600}>98.6% of test 3s correct</Txt>
      </In>
      <In t={io(p, 0.66, 0.78)}>
        <Txt x={480} y={418} size={16} anchor="middle">Only 7s and 8s in the transfer set: 47.3% test errors,</Txt>
        <Txt x={480} y={444} size={16} anchor="middle">13.2% after lowering the 7 and 8 biases by 7.6.</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={500} size={18} anchor="middle" tone="muted">The soft targets on other digits described what a 3 looks like. (Biases tuned on the test set.)</Txt></In>
    </g>
  )
}

function Speech({ p }: Frame) {
  const t = io(p, 0.3, 0.6)
  const data = [
    { label: 'Baseline', value: 0.9, tone: 'muted' as Tone },
    { label: '10× ensemble', value: 3.1, tone: 'a' as Tone },
    { label: 'Distilled single', value: 2.8, tone: 'accent' as Tone },
  ]
  const wer = ['10.9%', '10.7%', '10.7%']
  const spec = ['8 hidden layers × 2560 ReLU', 'softmax over 14,000 HMM states', 'about 85M parameters', '~2000 hours of English speech,', '~700M training examples']
  return (
    <g>
      <SceneHead p={p} kicker="Results" title="Speech: one model keeps the ensemble's gain" />
      <In t={io(p, 0.02, 0.14)}>
        <Box x={40} y={110} w={330} h={260} tone="b" fill={0.07} />
        <Txt x={62} y={142} size={18} weight={600} tone="b">Android voice search</Txt>
        <Txt x={62} y={166} size={15} tone="muted">acoustic model (an older version)</Txt>
        {spec.map((s, i) => <Txt key={s} x={62} y={210 + i * 32} size={16}>{s}</Txt>)}
      </In>
      <In t={io(p, 0.2, 0.3)}>
        <Txt x={410} y={124} size={16} tone="muted">Test frame accuracy (axis starts at 58%)</Txt>
        <Txt x={905} y={124} size={16} tone="muted" anchor="end">WER</Txt>
      </In>
      <Bars x={380} y={140} w={480} data={data} max={3.4} t={t} row={56} labelW={170} fmt={v => (v + 58).toFixed(1) + '%'} />
      {wer.map((w, i) => <In key={i} t={io(p, 0.5 + i * 0.04, 0.6 + i * 0.04)}><Txt x={905} y={164 + i * 56} size={17} anchor="end" mono tone={i === 0 ? 'muted' : 'ink'}>{w}</Txt></In>)}
      <In t={io(p, 0.66, 0.8)} dx={0} dy={10}>
        <Box x={410} y={320} w={500} h={70} tone="accent" fill={0.12} />
        <Txt x={660} y={346} size={19} anchor="middle" tone="accent" weight={600}>More than 80% of the frame-accuracy gain</Txt>
        <Txt x={660} y={372} size={16} anchor="middle" tone="muted">from 10 models, in one model of the same size</Txt>
      </In>
      <In t={io(p, 0.75, 0.86)}><Txt x={40} y={420} size={15} tone="muted">Distilled with T in {'{1, 2, 5, 10}'} tried, and a relative weight of 0.5 on the hard-target loss.</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={480} size={18} anchor="middle" tone="muted">The ensemble's word error rate (10.7%) is matched exactly,</Txt></In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={508} size={18} anchor="middle" tone="muted">at a tenth of the ensemble's inference cost.</Txt></In>
    </g>
  )
}

function ThreePercent({ p }: Frame) {
  const rows = [
    { label: 'Hard targets, 100% of data', train: 63.4, test: 58.9, tone: 'muted' as Tone },
    { label: 'Hard targets, 3% of data', train: 67.3, test: 44.5, tone: 'd' as Tone },
    { label: 'Soft targets, 3% of data', train: 65.4, test: 57.0, tone: 'accent' as Tone },
  ]
  const x0 = 310, W = 470 / 70
  return (
    <g>
      <SceneHead p={p} kicker="Results" title="Soft targets are a strong regulariser" />
      <In t={io(p, 0.02, 0.12)}>
        <Txt x={48} y={115} size={16} tone="muted">Same 85M-parameter speech model, frame accuracy</Txt>
        <rect x={640} y={106} width={18} height={14} rx={3} fill={col('rule')} />
        <Txt x={666} y={113} size={15} tone="muted">train</Txt>
        <rect x={730} y={106} width={18} height={14} rx={3} fill={col('accent')} />
        <Txt x={756} y={113} size={15} tone="muted">test</Txt>
      </In>
      {rows.map((r, i) => {
        const y = 150 + i * 100
        const t = io(p, 0.12 + i * 0.18, 0.3 + i * 0.18)
        return (
          <g key={r.label} opacity={t > 0 ? 1 : 0}>
            <Txt x={x0 - 14} y={y + 24} size={17} anchor="end" tone={i === 0 ? 'muted' : 'ink'}>{r.label}</Txt>
            <rect x={x0} y={y} width={r.train * W * t} height={20} rx={4} fill={col('rule')} />
            <Txt x={x0 + r.train * W * t + 8} y={y + 10} size={15} mono tone="muted">{(r.train * t).toFixed(1)}%</Txt>
            <rect x={x0} y={y + 26} width={r.test * W * t} height={24} rx={4} fill={col(r.tone)} fillOpacity={0.85} />
            <Txt x={x0 + r.test * W * t + 8} y={y + 38} size={17} mono weight={600}>{(r.test * t).toFixed(1)}%</Txt>
          </g>
        )
      })}
      <In t={io(p, 0.5, 0.6)}><Txt x={x0 + 44.5 * W + 80} y={288} size={15} tone="d">overfits: early-stopped</Txt></In>
      <In t={io(p, 0.68, 0.78)}><Txt x={x0 + 57 * W + 80} y={388} size={15} tone="accent">no early stopping</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={480} size={18} anchor="middle" tone="muted">With 3% of the data (about 20M examples), soft targets from a model trained on all of it</Txt></In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={506} size={18} anchor="middle" tone="muted">got within about 2 points of the full-data model.</Txt></In>
    </g>
  )
}

function Specialists({ p }: Frame) {
  const specs = [
    'Tea party, Easter, Bridal shower, …',
    'Bridge, Suspension bridge, Viaduct, …',
    'Toyota Corolla E100, Opel Astra, …',
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Scaling up" title="Specialists for classes the generalist confuses" />
      <In t={io(p, 0.02, 0.14)}><Box x={40} y={220} w={200} h={90} label="Generalist" sub="trained ~6 months" tone="b" size={21} /></In>
      <In t={io(p, 0.04, 0.16)}><Txt x={140} y={340} size={15} anchor="middle" tone="muted">JFT: 100M images,</Txt><Txt x={140} y={362} size={15} anchor="middle" tone="muted">15,000 labels</Txt></In>
      {specs.map((s, i) => {
        const y = 115 + i * 78
        const t = io(p, 0.18 + i * 0.08, 0.3 + i * 0.08)
        return (
          <g key={s}>
            <Arrow x1={240} y1={265} x2={300} y2={y + 28} draw={t} tone="c" width={1.5} />
            <In t={t}><Box x={302} y={y} w={350} h={56} label={s} tone="c" size={15} fill={0.1} /></In>
          </g>
        )
      })}
      <In t={io(p, 0.42, 0.52)}>
        <Box x={302} y={349} w={350} h={56} tone="c" fill={0.04} dashed />
        <Txt x={477} y={370} size={15} anchor="middle">61 specialists, 300 classes each</Txt>
        <Txt x={477} y={391} size={14} anchor="middle" tone="muted">+ one "dustbin" class for everything else</Txt>
      </In>
      <In t={io(p, 0.5, 0.62)}>
        <Txt x={40} y={432} size={15} tone="muted">Clusters: K-means on the covariance of the generalist's predictions.</Txt>
        <Txt x={40} y={456} size={15} tone="muted">Each specialist starts from the generalist's weights and trains in days, independently.</Txt>
      </In>
      <In t={io(p, 0.6, 0.75)} dx={16} dy={0}>
        <Box x={685} y={115} w={240} h={290} tone="accent" fill={0.1} />
        <Txt x={805} y={148} size={15} anchor="middle" tone="muted">top-1 test accuracy</Txt>
        <Txt x={805} y={190} size={30} anchor="middle" weight={650} tone="accent" mono>25.0 → 26.1%</Txt>
        <Txt x={805} y={226} size={15} anchor="middle" tone="muted">4.4% relative gain</Txt>
        <line x1={705} y1={256} x2={905} y2={256} stroke={col('rule')} />
        <Txt x={805} y={284} size={15} anchor="middle" tone="muted">on specialist classes only</Txt>
        <Txt x={805} y={322} size={26} anchor="middle" weight={650} mono>43.1 → 45.9%</Txt>
        <Txt x={805} y={360} size={14} anchor="middle" tone="muted">more specialists covering a</Txt>
        <Txt x={805} y={380} size={14} anchor="middle" tone="muted">class, bigger gains</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={500} size={18} anchor="middle" tone="muted">Not distilled back into one net in this paper: the authors say so.</Txt></In>
    </g>
  )
}

function Takeaways({ p }: Frame) {
  const cards = [
    ['Soft targets carry knowledge', 'Probabilities on wrong answers show the student how the teacher generalises.'],
    ['Temperature, then T²', 'Same T for teacher and student, a small hard-label loss, soft loss × T².'],
    ['Cut inference cost', 'DistilBERT and many small open models are distilled. Pair it with quantization.'],
    ['The LLM version', 'Fine-tune a small model on a big model\'s outputs. Check the teacher\'s licence first.'],
  ]
  const tones = ['accent', 'b', 'c', 'd'] as const
  return (
    <g>
      <SceneHead p={p} kicker="What it means for you" title="Four things to remember" />
      {cards.map(([h, b], i) => (
        <In key={h} t={stagger(p, i, 4, 0.05, 0.6, 0.4)}>
          <Box x={60 + (i % 2) * 430} y={110 + Math.floor(i / 2) * 180} w={410} h={165} tone={tones[i]} fill={0.08} />
          <Txt x={84 + (i % 2) * 430} y={148 + Math.floor(i / 2) * 180} size={22} weight={650} tone={tones[i]}>{h}</Txt>
          <foreignObject x={84 + (i % 2) * 430} y={170 + Math.floor(i / 2) * 180} width={370} height={100}>
            <p className="pv-fo">{b}</p>
          </foreignObject>
        </In>
      ))}
      <In t={io(p, 0.75, 0.9)}><Txt x={480} y={500} size={18} anchor="middle" tone="muted">Next in the series: InstructGPT, which turns a base model into an assistant.</Txt></In>
    </g>
  )
}

// ---------- interactive figure: a temperature slider ----------

function TemperatureSlider() {
  const [T, setT] = useState(1)
  const q = probsAt(T)
  const H = -q.reduce((s, v) => s + (v > 0 ? v * Math.log2(v) : 0), 0)
  return (
    <div>
      <svg viewBox="0 0 960 400" role="img" aria-label="Softmax probabilities for the ten digits at the chosen temperature">
        <Txt x={40} y={34} size={20} mono>{`T = ${T.toFixed(1)}`}</Txt>
        <Txt x={920} y={34} size={16} anchor="end" tone="muted" mono>{`entropy ${H.toFixed(2)} bits (max ${Math.log2(10).toFixed(2)})`}</Txt>
        <DigitBars T={T} x0={120} base={350} H={260} gapW={72} barW={52} />
      </svg>
      <div className="pf-ctl">
        <span className="pv-mono" style={{ fontSize: '.8rem', minWidth: '2.6em' }}>T=1</span>
        <input type="range" min={1} max={20} step={0.1} value={T} aria-label="Temperature"
          onChange={e => setT(clamp(Number(e.target.value), 1, 20))} />
        <span className="pv-mono" style={{ fontSize: '.8rem' }}>20</span>
      </div>
    </div>
  )
}

// ---------- module ----------

const scenes: Scene[] = [
  { title: 'Title', View: Intro, ms: 7000, say: 'Distilling the Knowledge in a Neural Network, by Hinton, Vinyals and Dean at Google. Train a big, slow model, then teach a small model to copy its probabilities.' },
  { title: 'Larva and adult', View: Larva, say: 'Insects have a larva built to feed and an adult built to travel. Training and deployment differ in the same way. Training can be slow and use huge compute. Deployment serves many users under tight latency. So train a cumbersome model, then distil it into a small one.' },
  { title: 'Ensembles are expensive', View: Ensemble, say: 'The easiest way to gain accuracy is to train many models and average them. But every request then runs all of them, ten times the compute for ten models. Distillation keeps most of the gain and serves just one model.' },
  { title: 'Dark knowledge', View: DarkKnowledge, say: 'A hard label for this image just says "two". The teacher says more. It gives this two a one in a million chance of being a three, and one in a billion of being a seven. Those tiny ratios say which twos look like threes. A hard label throws that away.' },
  { title: 'Temperature', View: Temperature, say: 'Those probabilities are too small to matter in the loss. The fix is temperature: divide the logits by T before the softmax. At T equals one the answer looks one-hot. As T rises the small classes come up, and at twenty the distribution is nearly flat.' },
  { title: 'The training objective', View: Objective, say: 'The student is trained on two losses. A soft loss: cross-entropy with the teacher\'s soft targets, both at the same high temperature. And a hard loss: cross-entropy with the true labels at T equals one, given a much lower weight. After training, the student runs at T equals one.' },
  { title: 'Why T squared', View: TSquared, say: 'The soft loss\'s gradients shrink like one over T squared as the temperature rises. So the paper multiplies the soft loss by T squared. That keeps the balance between soft and hard losses steady when you try different temperatures.' },
  { title: 'Matching logits', View: LogitMatching, say: 'At high temperature the gradient becomes the difference of the logits, so distillation turns into Caruana\'s logit matching, a special case. At lower temperatures very negative logits are mostly ignored. For a tiny student with thirty units per layer, temperatures of 2.5 to 4 worked best.' },
  { title: 'MNIST results', View: Mnist, say: 'On MNIST the big regularised net made 67 test errors. A small net trained normally made 146. The same small net trained to match soft targets at temperature twenty made 74, closing almost all the gap.' },
  { title: 'The mythical 3', View: Mythical3, say: 'Then they removed every 3 from the transfer set. The student made 206 errors, 133 of them on threes, mostly because the bias for three was too low. Raising that bias by 3.5 gave 109 errors and 98.6 percent of test threes correct, for a digit the student had never seen.' },
  { title: 'Speech recognition', View: Speech, say: 'On the Android voice search acoustic model, the baseline reached 58.9 percent frame accuracy and 10.9 percent word error rate. An ensemble of ten reached 61.1 and 10.7. One distilled model reached 60.8 and 10.7: more than eighty percent of the gain, at the cost of one model.' },
  { title: 'Soft targets regularise', View: ThreePercent, say: 'With only three percent of the speech data, the model trained on hard labels overfit and peaked at 44.5 percent test accuracy. Trained on soft targets from the full-data model, it reached 57 percent without early stopping, close to the 58.9 of the full-data baseline.' },
  { title: 'Specialists', View: Specialists, say: 'On JFT, with a hundred million images and fifteen thousand labels, an ensemble was too slow to train. Instead they trained 61 specialists, each on a cluster of classes the generalist confuses. Accuracy rose from 25.0 to 26.1 percent, a 4.4 percent relative gain.' },
  { title: 'Takeaways', View: Takeaways, say: 'Four things to keep. Soft targets carry knowledge that hard labels lose. Use a temperature and scale the soft loss by T squared. Distillation is a main way to cut inference cost. And for LLMs, fine-tuning a small model on a big model\'s outputs is the same idea; check the teacher\'s licence first.' },
]

export const deck = { title: 'Distilling the Knowledge in a Neural Network', subtitle: 'Knowledge distillation, scene by scene', scenes }

export const figures: PaperModule['figures'] = {
  'larva-adult': { caption: 'Training and deployment have different needs, so they can use different models.', ms: 6500, h: 540, View: Larva },
  'ensemble-cost': { caption: 'An ensemble of 10 multiplies inference cost by 10. Distillation serves one model.', ms: 6500, h: 540, View: Ensemble },
  'dark-knowledge': { caption: 'A hard label vs the teacher\'s probabilities for a 2 (log scale, illustrative except the paper\'s 10⁻⁶ for "3" and 10⁻⁹ for "7").', ms: 7500, h: 540, View: DarkKnowledge },
  'temperature': { caption: 'The same logits through softmax(z / T) as T goes from 1 to 20 (illustrative logits).', ms: 8000, h: 540, View: Temperature },
  'temperature-slider': { caption: 'Drag the temperature. Same illustrative logits: at T = 1 the small probabilities are 10⁻⁶ and below; by T ≈ 4 they are big enough to learn from.', Component: TemperatureSlider },
  'distillation-objective': { caption: 'The student learns from the teacher\'s soft targets at temperature T and from the true labels at T = 1.', ms: 8000, h: 540, View: Objective },
  't-squared': { caption: 'Soft-loss gradients shrink like 1/T². Multiplying by T² keeps them level with the hard loss.', ms: 7000, h: 540, View: TSquared },
  'logit-matching': { caption: 'At high T the gradient is (z − v)/(NT²): logit matching. Lower T ignores very negative logits (illustrative values).', ms: 8000, h: 540, View: LogitMatching },
  'mnist-results': { caption: 'MNIST test errors from the paper: 67 for the teacher, 146 for the small net, 74 for the distilled small net.', ms: 6500, h: 540, View: Mnist },
  'mythical-three': { caption: 'With no 3s in the transfer set, the student still gets 98.6% of test 3s right once the 3 bias is raised by 3.5.', ms: 7500, h: 540, View: Mythical3 },
  'speech-results': { caption: 'Table 1 of the paper: one distilled model gets most of a 10-model ensemble\'s gain.', ms: 7000, h: 540, View: Speech },
  'three-percent': { caption: 'Table 5 of the paper: with 3% of the data, hard targets overfit; soft targets reach 57.0% test frame accuracy.', ms: 7000, h: 540, View: ThreePercent },
  'specialists': { caption: 'A generalist plus 61 specialists on JFT. Cluster examples are from the paper\'s Table 2.', ms: 7500, h: 540, View: Specialists },
}
