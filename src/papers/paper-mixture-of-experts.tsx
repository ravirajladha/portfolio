// Animated explainer for "Outrageously Large Neural Networks: The Sparsely-Gated
// Mixture-of-Experts Layer" (Shazeer et al., ICLR 2017, arXiv 1701.06538).
// Built on src/components/paper/kit.tsx, following docs/paper-explainers.md.
// Every number on screen is from the paper's text and tables unless the scene says it is illustrative.
import {
  Arrow, Bars, Box, In, Path, SceneHead, TitleCard, Token, Txt,
  clamp, col, io, lerp, seg, softmax, stagger, stepOf,
  type Frame, type PaperModule, type Scene, type Tone,
} from '../components/paper/kit'

// ---------- local helpers ----------

const CAT = ['a', 'b', 'c', 'd'] as const

/** Point at fraction u along a polyline (for dots that travel along a route). */
function along(pts: [number, number][], u: number): [number, number] {
  const s = pts.length - 1
  const f = clamp(u) * s
  const i = Math.min(s - 1, Math.floor(f))
  const t = f - i
  return [lerp(pts[i][0], pts[i + 1][0], t), lerp(pts[i][1], pts[i + 1][1], t)]
}

/** A dot that travels a route while u goes 0 -> 1 and disappears outside that window. */
function Mover({ pts, u, tone = 'accent', r = 7 }: { pts: [number, number][]; u: number; tone?: Tone; r?: number }) {
  if (u <= 0 || u >= 1) return null
  const [x, y] = along(pts, u)
  return <circle cx={x} cy={y} r={r} fill={col(tone)} />
}

/** Bottom takeaway line, same place in every scene. */
function Takeaway({ p, children, y = 515, size = 18, from = 0.86 }: { p: number; children: string; y?: number; size?: number; from?: number }) {
  return <In t={io(p, from, from + 0.1)}><Txt x={480} y={y} size={size} anchor="middle" tone="muted">{children}</Txt></In>
}

// ---------- scenes ----------

function Intro({ p }: Frame) {
  const n = 24
  const lit = [[3, 17], [8, 12], [5, 21], [1, 14], [10, 19]][stepOf(seg(p, 0.3, 1), 5)]
  return (
    <g>
      {Array.from({ length: n }, (_, i) => {
        const on = p > 0.3 && lit.includes(i)
        return (
          <rect key={i} x={480 - (n * 32) / 2 + i * 32 + 4} y={420} width={24} height={24} rx={4}
            fill={col(on ? 'accent' : 'muted')} fillOpacity={on ? 0.85 : 0.14} opacity={io(p, 0.1 + i * 0.006, 0.3 + i * 0.006)} />
        )
      })}
      <In t={io(p, 0.35, 0.5)}><Txt x={480} y={470} size={15} anchor="middle" tone="muted" mono>24 experts, 2 active per token (illustrative)</Txt></In>
      <TitleCard p={p} kicker="Shazeer, Hinton, Dean et al. · Google Brain · ICLR 2017" title="Outrageously Large Neural Networks"
        lines={['Thousands of experts in one layer. Each word uses only a few.', 'Up to 137 billion parameters at about the same compute per word.']} />
    </g>
  )
}

function Dense({ p }: Frame) {
  const toks = ['cat', 'sat', 'mat']
  const run = seg(p, 0.08, 0.5)
  const k = stepOf(run, 3)
  const ph = (run * 3) % 1
  const on = p > 0.08 && p < 0.5
  const glow = on ? Math.sin(ph * Math.PI) : p >= 0.5 ? 0.45 : 0
  const ox = 540, oy = 430
  return (
    <g>
      <SceneHead p={p} kicker="The problem" title="In a dense network, every weight works on every word" />
      <In t={io(p, 0.02, 0.1)}>
        <Token x={60} y={250} w={80} text={toks[k]} tone="accent" fill={0.2} />
        <Arrow x1={145} y1={270} x2={168} y2={270} tone="accent" />
      </In>
      {Array.from({ length: 64 }, (_, q) => {
        const i = Math.floor(q / 8), j = q % 8
        return <rect key={q} x={175 + j * 28} y={160 + i * 28} width={24} height={24} rx={3}
          fill={col('b')} fillOpacity={0.12 + glow * 0.7 * (0.75 + 0.25 * Math.sin(q * 1.7))} stroke={col('rule')} opacity={io(p, 0.02, 0.1)} />
      })}
      <In t={io(p, 0.05, 0.15)}>
        <Txt x={287} y={410} size={16} anchor="middle" tone="muted">all 64 weights light up</Txt>
        <Txt x={287} y={434} size={16} anchor="middle" tone="muted">for every single token</Txt>
      </In>

      <g opacity={io(p, 0.4, 0.5)}>
        <line x1={ox} y1={oy} x2={900} y2={oy} stroke={col('muted')} strokeWidth={1.5} />
        <line x1={ox} y1={oy} x2={ox} y2={130} stroke={col('muted')} strokeWidth={1.5} />
        <Txt x={900} y={452} size={15} anchor="end" tone="muted">parameters (capacity) →</Txt>
        <Txt x={550} y={130} size={15} tone="muted">compute per word ↑</Txt>
      </g>
      <Path d={`M${ox},${oy} L760,150`} draw={io(p, 0.45, 0.62)} tone="b" width={3} />
      <In t={io(p, 0.58, 0.68)}>
        <Txt x={772} y={152} size={16} tone="b">dense:</Txt>
        <Txt x={772} y={174} size={16} tone="b">cost grows with size</Txt>
      </In>
      <Path d={`M${ox},${oy} L880,395`} draw={io(p, 0.66, 0.8)} tone="accent" width={3} dashed />
      <In t={io(p, 0.74, 0.84)}>
        <Txt x={880} y={340} size={16} anchor="end" tone="accent">the goal:</Txt>
        <Txt x={880} y={362} size={16} anchor="end" tone="accent">capacity without the compute</Txt>
      </In>
      <Takeaway p={p} size={17}>Grow model and data together and training cost grows roughly quadratically (the paper's words).</Takeaway>
    </g>
  )
}

function Obstacles({ p }: Frame) {
  const rows: [string, string][] = [
    ['GPUs hate branching', 'They are much faster at arithmetic than at if/else.'],
    ['Batches shrink', 'Each switched-on piece sees only part of the batch.'],
    ['Network bandwidth', 'GPU compute can be thousands of times the network speed.'],
    ['Extra loss terms', 'Sparsity and balance need losses of their own.'],
    ['Data too small', 'Earlier work used image sets of up to 600,000 images.'],
  ]
  return (
    <g>
      <SceneHead p={p} kicker="The problem" title="Conditional computation: a good idea that never paid off" />
      <In t={io(p, 0.02, 0.1)}><Txt x={48} y={112} size={17} tone="muted">Run only part of the network for each input. Five things got in the way:</Txt></In>
      {rows.map(([h, b], i) => (
        <In key={h} t={stagger(p, i, 5, 0.1, 0.7, 0.4)} dx={-16} dy={0}>
          <Box x={48} y={140 + i * 66} w={250} h={50} label={h} tone={i === 4 ? 'accent' : CAT[i % 4]} size={18} fill={0.12} />
          <Txt x={322} y={165 + i * 66} size={18}>{b}</Txt>
        </In>
      ))}
      <Takeaway p={p}>The paper attacks all five. Most of its design follows from this list.</Takeaway>
    </g>
  )
}

const CHOSEN = [2, 5]
const GATE_W = [0, 0, 0.7, 0, 0, 0.3, 0, 0]

function MoELayer({ p }: Frame) {
  const ex = 420, ew = 170, eh = 36
  const ey = (i: number) => 110 + i * 46
  const pick = io(p, 0.45, 0.55)
  const sx = 730, sy = 290
  return (
    <g>
      <SceneHead p={p} kicker="The mechanism" title="The MoE layer: many experts and a gate" />
      {GATE_W.map((w, i) => {
        const chosen = w > 0
        return (
          <In key={i} t={stagger(p, i, 8, 0.02, 0.2, 0.4)} dx={16} dy={0}>
            <Box x={ex} y={ey(i)} w={ew} h={eh} label={`Expert ${i + 1}`} size={16}
              tone={chosen && pick > 0 ? 'accent' : 'muted'} fill={chosen ? 0.1 + pick * 0.15 : 0.08} o={chosen ? 1 : 1 - pick * 0.55} />
            {chosen && <In t={pick}><Txt x={608} y={ey(i) + eh / 2} size={16} mono tone="accent">× {w}</Txt></In>}
          </In>
        )
      })}
      <In t={io(p, 0.12, 0.24)}>
        <Token x={60} y={180} w={90} h={44} text="x" size={22} tone="accent" fill={0.2} />
        <Txt x={105} y={160} size={14} anchor="middle" tone="muted">one token</Txt>
      </In>
      {GATE_W.map((w, i) => (
        <Path key={i} d={`M150,202 C280,202 300,${ey(i) + eh / 2} ${ex},${ey(i) + eh / 2}`} draw={io(p, 0.15, 0.3)}
          tone={w > 0 && pick > 0 ? 'accent' : 'rule'} width={w > 0 && pick > 0 ? 2.5 : 1.2} o={w > 0 ? 1 : 1 - pick * 0.6} />
      ))}
      <Arrow x1={105} y1={226} x2={105} y2={326} draw={io(p, 0.25, 0.33)} tone="muted" />
      <In t={io(p, 0.28, 0.38)}><Box x={30} y={330} w={210} h={56} label="Gating network G" size={17} tone="b" fill={0.14} /></In>
      <In t={io(p, 0.35, 0.45)}>
        <Txt x={30} y={412} size={15} mono tone="b">G(x) = [0, 0, 0.7, 0, 0, 0.3, 0, 0]</Txt>
        <Txt x={30} y={436} size={14} tone="muted">mostly zeros: a sparse vector</Txt>
      </In>
      {CHOSEN.map((i, n) => (
        <g key={i}>
          <Mover pts={[[150, 202], [300, ey(i) + eh / 2], [ex, ey(i) + eh / 2]]} u={seg(p, 0.5 + n * 0.02, 0.62 + n * 0.02)} />
          <Path d={`M660,${ey(i) + eh / 2} L${sx - 26},${sy}`} draw={io(p, 0.6, 0.7)} tone="accent" width={2.5} />
          <Mover pts={[[ex + ew, ey(i) + eh / 2], [sx, sy]]} u={seg(p, 0.64, 0.74)} />
        </g>
      ))}
      <In t={io(p, 0.62, 0.7)}>
        <circle cx={sx} cy={sy} r={26} fill={col('accent')} fillOpacity={0.15} stroke={col('accent')} strokeWidth={2} />
        <Txt x={sx} y={sy + 1} size={26} anchor="middle" tone="accent">Σ</Txt>
      </In>
      <Arrow x1={sx + 28} y1={sy} x2={808} y2={sy} draw={io(p, 0.72, 0.78)} tone="accent" />
      <In t={io(p, 0.74, 0.82)}><Box x={812} y={sy - 25} w={100} h={50} label="y" size={22} tone="accent" fill={0.2} mono /></In>
      <In t={io(p, 0.05, 0.15)}>
        <Txt x={790} y={140} size={21} anchor="middle" mono weight={600}>y = Σᵢ G(x)ᵢ · Eᵢ(x)</Txt>
        <Txt x={790} y={170} size={14} anchor="middle" tone="muted">sum over the chosen experts only</Txt>
      </In>
      <In t={io(p, 0.78, 0.86)}>
        <Txt x={790} y={390} size={16} anchor="middle" tone="muted">G(x)ᵢ = 0 → Eᵢ never runs</Txt>
        <Txt x={790} y={414} size={16} anchor="middle" tone="muted">6 of 8 experts skipped</Txt>
      </In>
      <Takeaway p={p} size={17}>Each expert is a small feed-forward net. Gate weights here are illustrative.</Takeaway>
    </g>
  )
}

// Noisy top-k: made-up logits chosen so that the noise changes the winners.
const CLEAN = [1.2, 0.4, 2.1, -0.3, 0.9, 1.9, 0.1, 1.6]
const NOISE = [0.2, -0.3, -0.6, 0.4, 0.3, 0.1, -0.2, 0.5]
const NOISY = CLEAN.map((v, i) => +(v + NOISE[i]).toFixed(1))
const TOPK = [...NOISY.keys()].sort((a, b) => NOISY[b] - NOISY[a]).slice(0, 2)
const TOPW = softmax(TOPK.map(i => NOISY[i]))

function Gating({ p }: Frame) {
  const base = 330, sc = 55, bw = 50
  const bx = (i: number) => 150 + i * 90
  const sNoise = io(p, 0.3, 0.42)
  const sKeep = io(p, 0.5, 0.58)
  const sSoft = io(p, 0.66, 0.76)
  const step = p < 0.28 ? 0 : p < 0.48 ? 1 : p < 0.64 ? 2 : 3
  const caps = [
    '1 · Clean scores x·W_g: one number per expert',
    '2 · Add Gaussian noise, scaled per expert by Softplus(x·W_noise)',
    '3 · Keep the top k = 2, set the rest to −∞',
    '4 · Softmax: −∞ becomes exactly 0, the winners share the weight',
  ]
  return (
    <g>
      <SceneHead p={p} kicker="The mechanism" title="Noisy top-k gating, step by step" />
      <In t={io(p, 0.02, 0.1)}>
        <Txt x={48} y={112} size={16} mono>H(x)ᵢ = (x·W_g)ᵢ + StandardNormal() · Softplus((x·W_noise)ᵢ)</Txt>
        <Txt x={48} y={140} size={16} mono>G(x) = Softmax(KeepTopK(H(x), k))</Txt>
      </In>
      <line x1={120} y1={base} x2={850} y2={base} stroke={col('rule')} strokeWidth={1.5} opacity={io(p, 0.05, 0.12)} />
      {CLEAN.map((c, i) => {
        const v = lerp(c, NOISY[i], sNoise)
        const win = TOPK.includes(i)
        const grow = io(p, 0.08 + i * 0.015, 0.2 + i * 0.015)
        const h = v * sc * grow
        const fade = win ? 1 : 1 - sKeep * 0.7
        const tone: Tone = win && sKeep > 0 ? 'accent' : 'b'
        return (
          <g key={i}>
            <rect x={bx(i)} y={h >= 0 ? base - h : base} width={bw} height={Math.abs(h)} rx={4} fill={col(tone)} fillOpacity={0.8 * fade} />
            <Txt x={bx(i) + bw / 2} y={(h >= 0 ? base - h : base) - 14} size={15} anchor="middle" mono o={grow} tone={!win && sKeep > 0.5 ? 'muted' : 'ink'}>
              {!win && sKeep > 0.5 ? '−∞' : v.toFixed(1)}
            </Txt>
            <Txt x={bx(i) + bw / 2} y={358} size={15} anchor="middle" mono tone="muted" o={grow}>E{i + 1}</Txt>
            {p > 0.3 && p < 0.64 && <Txt x={bx(i) + bw / 2} y={384} size={14} anchor="middle" mono tone="c" o={sNoise}>{NOISE[i] >= 0 ? '+' : '−'}{Math.abs(NOISE[i]).toFixed(1)}</Txt>}
            <In t={sSoft}>
              <Txt x={bx(i) + bw / 2} y={410} size={win ? 20 : 16} anchor="middle" mono weight={win ? 650 : 400} tone={win ? 'accent' : 'muted'}>
                {win ? TOPW[TOPK.indexOf(i)].toFixed(2) : '0'}
              </Txt>
            </In>
          </g>
        )
      })}
      {p > 0.3 && p < 0.64 && <Txt x={110} y={384} size={14} anchor="end" tone="c" o={sNoise}>noise</Txt>}
      <In t={sSoft}><Txt x={110} y={410} size={14} anchor="end" tone="accent">G(x)</Txt></In>
      {p > 0.08 && <Txt x={480} y={455} size={18} anchor="middle" tone="accent">{caps[step]}</Txt>}
      <Takeaway p={p} size={17}>The noise let expert 8 beat expert 3 this time. Scores are illustrative.</Takeaway>
    </g>
  )
}

const WORDS = ['The', 'research', 'plays', 'a', 'leading', 'role']
const ROUTES = [[0, 3], [1, 6], [2, 4], [5, 2], [4, 7], [1, 3]]

function Sentence({ p }: Frame) {
  const tx = (i: number) => 220 + i * 125
  const ex = (j: number) => 170 + j * 92 + 35
  const yL2 = 120, yE = 215, yL1 = 345, yT = 425
  const run = seg(p, 0.15, 0.68)
  const k = stepOf(run, 6)
  const all = io(p, 0.72, 0.82)
  return (
    <g>
      <SceneHead p={p} kicker="The mechanism" title="One MoE, applied at every position" />
      <In t={io(p, 0.02, 0.12)}>
        <Txt x={48} y={yL2 + 17} size={14} mono tone="muted">LSTM 2</Txt>
        <Txt x={48} y={yE + 25} size={14} mono tone="muted">MoE</Txt>
        <Txt x={48} y={yL1 + 17} size={14} mono tone="muted">LSTM 1</Txt>
        <Txt x={48} y={yT + 20} size={14} mono tone="muted">words</Txt>
        {WORDS.map((w, i) => (
          <g key={i}>
            <Box x={tx(i) - 40} y={yL2} w={80} h={34} label="LSTM" size={14} tone="b" fill={0.1} />
            <Box x={tx(i) - 40} y={yL1} w={80} h={34} label="LSTM" size={14} tone="b" fill={0.1} />
            <Token x={tx(i) - 50} y={yT} w={100} text={w} size={16} tone={p > 0.15 && i === k && all === 0 ? 'accent' : 'ink'} fill={0.1} />
            <line x1={tx(i)} y1={yT} x2={tx(i)} y2={yL1 + 34} stroke={col('rule')} strokeWidth={1.5} />
          </g>
        ))}
        {Array.from({ length: 8 }, (_, j) => {
          const used = p > 0.15 && all === 0 && ROUTES[k].includes(j)
          return <Box key={j} x={170 + j * 92} y={yE} w={70} h={50} label={`E${j + 1}`} size={16} tone={used ? 'accent' : 'c'} fill={used ? 0.3 : 0.1} />
        })}
      </In>
      {WORDS.map((_, i) => {
        const vis = all > 0 ? all * 0.8 : p > 0.15 && i <= k ? (i === k ? 1 : 0.25) : 0
        if (vis <= 0) return null
        const tone: Tone = i === k && all === 0 ? 'accent' : 'muted'
        return ROUTES[i].map(j => (
          <g key={`${i}-${j}`} opacity={vis}>
            <line x1={tx(i)} y1={yL1} x2={ex(j)} y2={yE + 50} stroke={col(tone)} strokeWidth={i === k && all === 0 ? 2.5 : 1.4} />
            <line x1={ex(j)} y1={yE} x2={tx(i)} y2={yL2 + 34} stroke={col(tone)} strokeWidth={i === k && all === 0 ? 2.5 : 1.4} />
          </g>
        ))
      })}
      {p > 0.15 && all === 0 && <Txt x={tx(k)} y={yT + 60} size={15} anchor="middle" tone="accent" mono>experts {ROUTES[k][0] + 1} and {ROUTES[k][1] + 1}</Txt>}
      <In t={all}><Txt x={480} y={yT + 60} size={16} anchor="middle" tone="accent">wait for LSTM 1 to finish, then send all positions to the experts as one batch</Txt></In>
      <Takeaway p={p} size={17}>Each word can pick different experts. Routes are illustrative; the layout follows the paper's Figure 1.</Takeaway>
    </g>
  )
}

const SHARE_END = [0.05, 0.32, 0.03, 0.04, 0.36, 0.08, 0.06, 0.06]

function RichGetRicher({ p }: Frame) {
  const t = io(p, 0.12, 0.62)
  const base = 410
  const loop = ['gate picks the expert a bit more', 'the expert gets more training', 'it gets better, so it scores higher']
  return (
    <g>
      <SceneHead p={p} kicker="The catch" title="Left alone, the gate picks the same few experts" />
      <In t={io(p, 0.02, 0.1)}><Txt x={60} y={118} size={16} tone="muted">share of tokens per expert</Txt></In>
      {SHARE_END.map((s, i) => {
        const v = lerp(1 / 8, s, t)
        const h = v * 600
        return (
          <g key={i} opacity={io(p, 0.03, 0.12)}>
            <rect x={70 + i * 55} y={base - h} width={40} height={h} rx={4} fill={col(s > 0.2 ? 'd' : 'b')} fillOpacity={0.8} />
            <Txt x={90 + i * 55} y={base + 20} size={14} anchor="middle" mono tone="muted">E{i + 1}</Txt>
          </g>
        )
      })}
      <g opacity={io(p, 0.08, 0.14)}>
        <line x1={70} y1={462} x2={505} y2={462} stroke={col('rule')} strokeWidth={6} strokeLinecap="round" />
        <line x1={70} y1={462} x2={70 + 435 * t} y2={462} stroke={col('muted')} strokeWidth={6} strokeLinecap="round" />
        <Txt x={505} y={482} size={14} anchor="end" tone="muted">training →</Txt>
      </g>
      {loop.map((l, i) => (
        <In key={l} t={io(p, 0.2 + i * 0.08, 0.3 + i * 0.08)} dx={16} dy={0}>
          <Box x={580} y={120 + i * 80} w={300} h={48} label={l} size={16} tone="d" fill={0.1} />
          {i < 2 && <Arrow x1={730} y1={170 + i * 80} x2={730} y2={198 + i * 80} tone="d" />}
        </In>
      ))}
      <Path d="M880,304 C935,304 935,144 884,144" draw={io(p, 0.42, 0.52)} tone="d" width={2} />
      <In t={io(p, 0.48, 0.54)}><polygon points="884,144 896,137 896,151" fill={col('d')} /></In>
      <In t={io(p, 0.66, 0.78)}>
        <Box x={560} y={360} w={340} h={100} tone="accent" fill={0.1} />
        <Txt x={580} y={384} size={15} tone="muted">Paper, Table 6, no balancing loss:</Txt>
        <Txt x={580} y={414} size={18} tone="accent" weight={600}>busiest expert: 17.8× average load</Txt>
        <Txt x={580} y={442} size={15} tone="muted" mono>CV(importance) = 3.04</Txt>
      </In>
      <Takeaway p={p} size={17}>Self-reinforcing: favoured experts improve and get picked even more. Bars illustrative.</Takeaway>
    </g>
  )
}

const T6 = [
  ['0.0', '0.0', '39.8', '3.04', '17.80'],
  ['0.2', '0.0', '35.6', '0.06', '1.47'],
  ['0.0', '0.2', '35.7', '0.22', '1.15'],
  ['0.1', '0.1', '35.6', '0.06', '1.14'],
]

function Balance({ p }: Frame) {
  const cols = [580, 650, 730, 820, 910]
  const head = ['w_imp', 'w_load', 'ppl', 'CV(imp)', 'max/mean']
  return (
    <g>
      <SceneHead p={p} kicker="The fix" title="Two extra losses keep the experts balanced" />
      <In t={io(p, 0.02, 0.1)}><Txt x={48} y={115} size={16} mono>Importance(X) = Σ G(x) over the batch</Txt></In>
      <In t={io(p, 0.08, 0.16)}><Txt x={48} y={143} size={16} mono>L_importance = w_imp · CV(Importance)²</Txt></In>
      <In t={io(p, 0.35, 0.43)}><Txt x={48} y={171} size={16} mono>L_load = w_load · CV(Load)²</Txt></In>
      <In t={io(p, 0.1, 0.18)}><Txt x={500} y={143} size={14} tone="muted">CV = std / mean: 0 when all equal</Txt></In>

      <In t={io(p, 0.18, 0.3)}>
        <Box x={48} y={215} w={120} h={44} label="Expert A" size={16} tone="b" fill={0.12} />
        {[0, 1].map(i => <circle key={i} cx={200 + i * 30} cy={237} r={12} fill={col('b')} fillOpacity={0.85} />)}
        <Txt x={350} y={237} size={16} mono>2 × 0.9 = 1.8</Txt>
        <Box x={48} y={285} w={120} h={44} label="Expert B" size={16} tone="c" fill={0.12} />
        {[0, 1, 2, 3, 4, 5].map(i => <circle key={i} cx={194 + i * 25} cy={307} r={6} fill={col('c')} fillOpacity={0.85} />)}
        <Txt x={350} y={307} size={16} mono>6 × 0.3 = 1.8</Txt>
        <Txt x={194} y={350} size={13} tone="muted">tokens × gate weight (illustrative)</Txt>
      </In>
      <In t={io(p, 0.3, 0.38)}><Txt x={48} y={385} size={17} tone="d">Same importance, 3× the load → a second loss on load</Txt></In>
      <In t={io(p, 0.42, 0.5)}>
        <Txt x={48} y={418} size={15} tone="muted">Load: a smooth estimate of the count,</Txt>
        <Txt x={48} y={440} size={15} tone="muted">differentiable thanks to the gate noise.</Txt>
      </In>

      <In t={io(p, 0.52, 0.6)}>
        <Txt x={520} y={200} size={14} tone="accent" mono>Table 6 · MoE-256, 10 epochs</Txt>
        {head.map((h, c) => <Txt key={h} x={cols[c]} y={228} size={13} anchor="end" tone="muted" mono>{h}</Txt>)}
        <line x1={520} y1={242} x2={915} y2={242} stroke={col('rule')} />
      </In>
      {T6.map((r, i) => (
        <In key={i} t={io(p, 0.58 + i * 0.05, 0.66 + i * 0.05)}>
          {r.map((v, c) => <Txt key={c} x={cols[c]} y={262 + i * 32} size={15} anchor="end" mono tone={i === 0 ? 'd' : i === 3 ? 'accent' : 'ink'}>{v}</Txt>)}
        </In>
      ))}
      <In t={io(p, 0.8, 0.88)}><Txt x={520} y={420} size={14} tone="muted">0.1 / 0.1 is what the 1B Word models used</Txt></In>
      <Takeaway p={p} size={17}>Either loss fixes quality (39.8 → about 35.6). The load loss also caps the busiest expert.</Takeaway>
    </g>
  )
}

function ShrinkingBatch({ p }: Frame) {
  const A = 1 - io(p, 0.38, 0.44)
  const B = io(p, 0.42, 0.48)
  const px = (i: number) => 48 + i * 222
  return (
    <g>
      <SceneHead p={p} kicker="Making it fast" title="The shrinking batch, and the fix" />
      {[0, 1, 2, 3].map(g => (
        <In key={g} t={stagger(p, g, 4, 0.02, 0.15, 0.4)}>
          <rect x={px(g)} y={105} width={200} height={290} rx={10} fill="none" stroke={col('rule')} strokeDasharray="6 5" />
          <Txt x={px(g) + 100} y={124} size={14} anchor="middle" mono tone="muted">GPU {g + 1}</Txt>
          {Array.from({ length: 16 }, (_, q) => (
            <circle key={q} cx={px(g) + 30 + (q % 8) * 20} cy={150 + Math.floor(q / 8) * 18} r={6} fill={col('b')} fillOpacity={0.8} />
          ))}
          <Txt x={px(g) + 100} y={192} size={13} anchor="middle" tone="muted">batch b = 16</Txt>
          <g opacity={A}>
            {Array.from({ length: 8 }, (_, e) => (
              <g key={e}>
                <rect x={px(g) + 14 + (e % 4) * 45} y={225 + Math.floor(e / 4) * 60} width={38} height={44} rx={5} fill={col('c')} fillOpacity={0.12} stroke={col('c')} />
                <Txt x={px(g) + 33 + (e % 4) * 45} y={240 + Math.floor(e / 4) * 60} size={13} anchor="middle" mono tone="muted">E{e + 1}</Txt>
                <Txt x={px(g) + 33 + (e % 4) * 45} y={258 + Math.floor(e / 4) * 60} size={14} anchor="middle" mono tone="d">4</Txt>
              </g>
            ))}
            <Txt x={px(g) + 100} y={365} size={13} anchor="middle" tone="muted">a full copy of all 8</Txt>
          </g>
          <g opacity={B}>
            {[0, 1].map(e => (
              <g key={e}>
                <rect x={px(g) + 14 + e * 92} y={255} width={80} height={70} rx={8} fill={col('accent')} fillOpacity={0.15} stroke={col('accent')} strokeWidth={1.6} />
                <Txt x={px(g) + 54 + e * 92} y={276} size={15} anchor="middle" mono>E{g * 2 + e + 1}</Txt>
                <Txt x={px(g) + 54 + e * 92} y={304} size={20} anchor="middle" mono weight={650} tone="accent">16</Txt>
              </g>
            ))}
            <Txt x={px(g) + 100} y={365} size={13} anchor="middle" tone="muted">one shard of the experts</Txt>
          </g>
        </In>
      ))}
      {B > 0 && [0, 1, 2, 3].map(a => [0, 1, 2, 3].map(b => (
        <Path key={`${a}${b}`} d={`M${px(a) + 100},200 C${px(a) + 100},232 ${px(b) + 100},222 ${px(b) + 100},252`} draw={io(p, 0.46, 0.6)} tone="accent" width={1.2} o={0.45} />
      )))}
      <g opacity={A}>
        <Txt x={480} y={425} size={18} anchor="middle" mono>naive: each expert gets k·b / n = 2·16 / 8 = 4 examples</Txt>
      </g>
      <g opacity={B}>
        <Txt x={480} y={425} size={18} anchor="middle" mono tone="accent">shared experts: k·b·d / n = 2·16·4 / 8 = 16 examples</Txt>
        <Txt x={480} y={460} size={15} anchor="middle" tone="muted">LSTMs and gate copied on every GPU (data parallel) · experts sharded (model parallel)</Txt>
      </g>
      <Takeaway p={p} size={17}>Add GPUs and experts together and each expert's batch stays large. Numbers illustrative.</Takeaway>
    </g>
  )
}

const H_GROUPS = [[1, 5], [], [3, 6], []] as number[][]

function Hierarchical({ p }: Frame) {
  const gy = (g: number) => 110 + g * 86
  const pick = io(p, 0.42, 0.52)
  const pick2 = io(p, 0.56, 0.66)
  return (
    <g>
      <SceneHead p={p} kicker="Scaling the gate" title="Hierarchical MoE: pick groups, then experts" />
      <In t={io(p, 0.02, 0.1)}><Token x={40} y={265} w={70} h={44} text="x" size={22} tone="accent" fill={0.2} /></In>
      <Arrow x1={112} y1={287} x2={136} y2={287} draw={io(p, 0.08, 0.14)} tone="muted" />
      <In t={io(p, 0.1, 0.2)}><Box x={140} y={257} w={160} h={60} label="Primary gate" sub="picks k = 2 groups" size={17} tone="b" fill={0.14} /></In>
      {H_GROUPS.map((ch, g) => {
        const on = ch.length > 0
        const y = gy(g)
        return (
          <g key={g}>
            <Path d={`M300,287 C330,287 330,${y + 36} 360,${y + 36}`} draw={io(p, 0.3, 0.42)} tone={on && pick > 0 ? 'accent' : 'rule'} width={on && pick > 0 ? 2.5 : 1.2} />
            <In t={stagger(p, g, 4, 0.12, 0.35, 0.4)} dx={16} dy={0}>
              <g opacity={on ? 1 : 1 - pick * 0.55}>
                <rect x={360} y={y} width={540} height={72} rx={10} fill={col(on && pick > 0 ? 'accent' : 'muted')} fillOpacity={0.06} stroke={col(on && pick > 0 ? 'accent' : 'rule')} strokeWidth={1.4} />
                <Box x={375} y={y + 16} w={80} h={40} label={`G${g + 1}`} size={16} tone="b" fill={0.14} mono />
                {Array.from({ length: 8 }, (_, j) => {
                  const used = on && ch.includes(j) && pick2 > 0
                  return (
                    <g key={j}>
                      {used && <Path d={`M455,${y + 36} C470,${y + 36} 470,${y + 36} ${482 + j * 52},${y + 36}`} draw={pick2} tone="accent" width={1.6} o={0.6} />}
                      <rect x={480 + j * 52} y={y + 15} width={42} height={42} rx={5} fill={col(used ? 'accent' : 'c')} fillOpacity={used ? 0.55 : 0.12} stroke={col(used ? 'accent' : 'c')} />
                    </g>
                  )
                })}
              </g>
            </In>
          </g>
        )
      })}
      <In t={io(p, 0.5, 0.6)}><Txt x={220} y={350} size={15} anchor="middle" tone="muted">each group has its</Txt><Txt x={220} y={372} size={15} anchor="middle" tone="muted">own gate: k = 2 again</Txt></In>
      <In t={io(p, 0.7, 0.8)}><Txt x={480} y={474} size={17} anchor="middle" mono>y = Σᵢ Σⱼ G_primary(x)ᵢ · Gᵢ(x)ⱼ · Eᵢ,ⱼ(x)</Txt></In>
      <Takeaway p={p} size={16}>MoE-4096-h: 16 groups (one per GPU), k = 2 at each level → 4 experts per word. 4 groups drawn.</Takeaway>
    </g>
  )
}

function Results1B({ p }: Frame) {
  const t = io(p, 0.1, 0.45)
  const data = [
    { label: 'dense LSTM · 9.4M', value: 44.7, tone: 'muted' as const },
    { label: '4 experts · 8.4M', value: 45.0, tone: 'b' as const },
    { label: '32 experts · 38M', value: 39.7, tone: 'b' as const },
    { label: '256 experts · 273M', value: 35.7, tone: 'b' as const },
    { label: '1024 experts · 1.1B', value: 34.6, tone: 'b' as const },
    { label: '4096 experts · 4.3B', value: 34.1, tone: 'accent' as const },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Results" title="More experts, same compute, better model" />
      <Txt x={48} y={112} size={16} tone="muted" o={io(p, 0.02, 0.1)}>1 Billion Word benchmark · test perplexity after 10 epochs (lower is better)</Txt>
      <Bars x={30} y={130} w={640} data={data.map(d => ({ ...d, value: d.value - 30 }))} max={16} t={t} row={44} labelW={210} fmt={v => (v + 30).toFixed(1)} />
      <g opacity={t}>
        <Txt x={240} y={408} size={14} tone="muted">all at about 8 million ops per word · axis starts at 30</Txt>
        <Txt x={240} y={430} size={14} tone="muted">label: experts · parameters excluding embeddings</Txt>
      </g>
      <In t={io(p, 0.5, 0.62)} dx={20} dy={0}>
        <Box x={680} y={130} w={240} h={110} tone="accent" fill={0.12} />
        <Txt x={800} y={168} size={38} anchor="middle" weight={650} tone="accent" mono>−24%</Txt>
        <Txt x={800} y={208} size={15} anchor="middle" tone="muted">perplexity, 4096 experts</Txt>
        <Txt x={800} y={226} size={15} anchor="middle" tone="muted">vs compute-matched baseline</Txt>
      </In>
      <In t={io(p, 0.64, 0.76)} dx={20} dy={0}>
        <Box x={680} y={260} w={240} h={150} tone="c" fill={0.12} />
        <Txt x={800} y={296} size={30} anchor="middle" weight={650} tone="c" mono>28.0 vs 34.7</Txt>
        <Txt x={800} y={334} size={15} anchor="middle" tone="muted">bigger-budget MoE (143M ops)</Txt>
        <Txt x={800} y={356} size={15} anchor="middle" tone="muted">vs best published LSTM</Txt>
        <Txt x={800} y={378} size={15} anchor="middle" tone="muted">(151M ops), both 10 epochs</Txt>
      </In>
      <Takeaway p={p} size={17}>The cheapest 4B-parameter MoE (34.1) beat the best published model (34.7) with 6% of its compute.</Takeaway>
    </g>
  )
}

// Table 8: experts, test perplexity after 10B words (.1 epoch) and 100B words (1 epoch), total params (billions).
const T8 = [
  { e: 0, a: 54.5, b: 47.0, prm: '0.1B' },
  { e: 32, a: 48.5, b: 40.4, prm: '0.1B' },
  { e: 256, a: 42.8, b: 35.3, prm: '0.4B' },
  { e: 1024, a: 40.3, b: 32.7, prm: '1.2B' },
  { e: 4096, a: 38.9, b: 30.9, prm: '4.4B' },
  { e: 16384, a: 38.2, b: 29.7, prm: '17.3B' },
  { e: 65536, a: 38.2, b: 28.9, prm: '68.9B' },
  { e: 131072, a: 39.8, b: 29.2, prm: '137.7B' },
]

function Results100B({ p }: Frame) {
  const X = (e: number) => (e === 0 ? 140 : 210 + (Math.log2(e) - 5) * 54)
  const Y = (v: number) => 440 - ((v - 25) / 32) * 310
  const line = (k: 'a' | 'b') => 'M' + T8.map(r => `${X(r.e)},${Y(r[k])}`).join(' L')
  const da = io(p, 0.15, 0.45), db = io(p, 0.3, 0.6)
  return (
    <g>
      <SceneHead p={p} kicker="Results" title="Up to 137 billion parameters on 100 billion words" />
      <Txt x={48} y={110} size={16} tone="muted" o={io(p, 0.02, 0.1)}>Google News corpus · test perplexity · about 8 to 10 million ops per word for every model</Txt>
      <g opacity={io(p, 0.04, 0.12)}>
        <line x1={100} y1={440} x2={880} y2={440} stroke={col('muted')} />
        <line x1={100} y1={440} x2={100} y2={130} stroke={col('muted')} />
        {[30, 40, 50].map(v => (
          <g key={v}>
            <line x1={100} y1={Y(v)} x2={880} y2={Y(v)} stroke={col('rule')} strokeDasharray="3 5" />
            <Txt x={92} y={Y(v)} size={13} anchor="end" mono tone="muted">{v}</Txt>
          </g>
        ))}
        {T8.map(r => (
          <g key={r.e}>
            <Txt x={X(r.e)} y={458} size={13} anchor="middle" mono tone="muted">{r.e === 0 ? 'LSTM' : String(r.e)}</Txt>
            <Txt x={X(r.e)} y={478} size={13} anchor="middle" mono tone="ink">{r.prm}</Txt>
          </g>
        ))}
        <Txt x={60} y={458} size={13} anchor="end" tone="muted">experts</Txt>
        <Txt x={60} y={478} size={13} anchor="end" tone="muted">params</Txt>
      </g>
      <Path d={line('a')} draw={da} tone="muted" width={2.5} />
      <Path d={line('b')} draw={db} tone="accent" width={3} />
      {T8.map((r, i) => (
        <g key={r.e}>
          {da > (i + 0.5) / 8 && <circle cx={X(r.e)} cy={Y(r.a)} r={4.5} fill={col('muted')} />}
          {db > (i + 0.5) / 8 && <circle cx={X(r.e)} cy={Y(r.b)} r={5} fill={col('accent')} />}
        </g>
      ))}
      <In t={io(p, 0.42, 0.5)}><Txt x={X(131072) + 10} y={Y(39.8)} size={14} tone="muted">10B words</Txt></In>
      <In t={io(p, 0.58, 0.66)}><Txt x={X(131072) + 10} y={Y(29.2) + 4} size={14} tone="accent">100B words</Txt></In>
      <In t={io(p, 0.64, 0.74)}>
        <Txt x={870} y={250} size={15} anchor="end" tone="accent">65536 experts: −39% vs the LSTM (47.0 → 28.9)</Txt>
      </In>
      <In t={io(p, 0.74, 0.84)}>
        <Txt x={870} y={190} size={15} anchor="end" tone="muted">131072 experts got slightly worse,</Txt>
        <Txt x={870} y={212} size={15} anchor="end" tone="muted">"possibly a result of too much sparsity"</Txt>
      </In>
      <Takeaway p={p} y={515} size={17}>The gap between the curves grows: extra capacity pays off most with more data.</Takeaway>
    </g>
  )
}

function Translation({ p }: Frame) {
  const t1 = io(p, 0.08, 0.35), t2 = io(p, 0.3, 0.55)
  const fr = [
    { label: 'GNMT', value: 39.22, tone: 'muted' as const },
    { label: 'GNMT + RL', value: 39.92, tone: 'muted' as const },
    { label: 'MoE, 2048 experts', value: 40.56, tone: 'accent' as const },
  ]
  const de = [
    { label: 'GNMT', value: 24.91, tone: 'muted' as const },
    { label: 'GNMT + RL', value: 24.66, tone: 'muted' as const },
    { label: 'MoE, 2048 experts', value: 26.03, tone: 'accent' as const },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Results" title="Translation: better BLEU with less compute per word" />
      <Txt x={48} y={115} size={16} tone="muted" o={io(p, 0.02, 0.1)}>WMT'14 English→French, BLEU (axis starts at 36)</Txt>
      <Bars x={20} y={128} w={620} data={fr.map(d => ({ ...d, value: d.value - 36 }))} max={5} t={t1} row={40} labelW={200} fmt={() => ''} />
      {fr.map((d, i) => t1 > 0.95 && <Txt key={i} x={20 + 200 + 340 * ((d.value - 36) / 5) + 10} y={128 + i * 40 + 16} size={17} mono>{d.value.toFixed(2)}</Txt>)}
      <Txt x={48} y={275} size={16} tone="muted" o={io(p, 0.28, 0.35)}>WMT'14 English→German, BLEU (axis starts at 22)</Txt>
      <Bars x={20} y={288} w={620} data={de.map(d => ({ ...d, value: d.value - 22 }))} max={5} t={t2} row={40} labelW={200} fmt={() => ''} />
      {de.map((d, i) => t2 > 0.95 && <Txt key={i} x={20 + 200 + 340 * ((d.value - 22) / 5) + 10} y={288 + i * 40 + 16} size={17} mono>{d.value.toFixed(2)}</Txt>)}
      <In t={io(p, 0.5, 0.6)}><Txt x={48} y={430} size={15} tone="muted">MoE: 8.7B parameters, 85M ops per word · GNMT: 278M parameters, 214M ops per word</Txt></In>
      <In t={io(p, 0.6, 0.74)} dx={20} dy={0}>
        <Box x={660} y={128} w={260} h={270} tone="c" fill={0.1} />
        <Txt x={790} y={156} size={16} anchor="middle" tone="c" weight={600}>One multilingual model</Txt>
        <Txt x={790} y={180} size={14} anchor="middle" tone="muted">12 language pairs, vs GNMT-Multi</Txt>
        <Txt x={790} y={228} size={40} anchor="middle" weight={650} tone="c" mono>−19%</Txt>
        <Txt x={790} y={264} size={15} anchor="middle" tone="muted">dev perplexity</Txt>
        <Txt x={790} y={306} size={17} anchor="middle">better BLEU on 11 of 12</Txt>
        <Txt x={790} y={332} size={15} anchor="middle" tone="muted">up to +5.84 (Korean→English)</Txt>
        <Txt x={790} y={370} size={14} anchor="middle" tone="muted">102M vs 212M ops per word</Txt>
      </In>
      <Takeaway p={p} size={17}>A sparse model with over 30× the parameters still needed fewer operations per word.</Takeaway>
    </g>
  )
}

function Takeaways({ p }: Frame) {
  const cards = [
    ['Parameters ≠ compute', 'MoE-4096-h: 4.3B parameters in the MoE layer, under 9M ops per word.'],
    ['Memory pays for every expert', 'Every expert sits in memory, so serving shards them across GPUs.'],
    ['Balance is a hot shard', 'Popular experts overflow while others idle. An auxiliary loss spreads the load.'],
    ['Later work, not this paper', 'Switch Transformer: 1 expert per token. Mixtral: 2 of 8 per layer.'],
  ]
  return (
    <g>
      <SceneHead p={p} kicker="What it means for you" title="Four things to remember" />
      {cards.map(([h, b], i) => (
        <In key={h} t={stagger(p, i, 4, 0.05, 0.6, 0.4)}>
          <Box x={60 + (i % 2) * 430} y={120 + Math.floor(i / 2) * 170} w={410} h={150} tone={(['accent', 'b', 'c', 'd'] as const)[i]} fill={0.08} />
          <Txt x={84 + (i % 2) * 430} y={160 + Math.floor(i / 2) * 170} size={22} weight={650} tone={(['accent', 'b', 'c', 'd'] as const)[i]}>{h}</Txt>
          <foreignObject x={84 + (i % 2) * 430} y={180 + Math.floor(i / 2) * 170} width={370} height={80}>
            <p className="pv-fo">{b}</p>
          </foreignObject>
        </In>
      ))}
      <In t={io(p, 0.75, 0.9)}><Txt x={480} y={500} size={18} anchor="middle" tone="muted">Next in the series: knowledge distillation.</Txt></In>
    </g>
  )
}

// Figure only: Table 9, what three of the 2048 encoder experts respond to.
const T9: { id: number; theme: string; ctx: string[] }[] = [
  { id: 381, theme: 'research, innovation', ctx: ['… with researchers , …', '… to innovation .', '… the generation of …', '… technology innovations is …', '… support innovation throughout …'] },
  { id: 752, theme: '“a” before a role', ctx: ['… plays a core …', '… plays a critical …', '… provides a legislative …', '… play a leading …', '… assume a leadership …'] },
  { id: 2004, theme: 'speed', ctx: ['… with rapidly growing …', '… under static conditions …', '… to swift ly …', '… the rapid and …', '… the fast est …'] },
]

function Specialists({ p }: Frame) {
  return (
    <g>
      <In t={io(p, 0, 0.1)}><Txt x={480} y={30} size={16} anchor="middle" tone="muted">Inputs with the highest gate value for three of 2048 experts (WMT'14 En→Fr encoder, Table 9)</Txt></In>
      {T9.map((c, k) => {
        const x = 40 + k * 300
        const tone = (['b', 'accent', 'c'] as const)[k]
        return (
          <In key={c.id} t={io(p, 0.05 + k * 0.12, 0.2 + k * 0.12)}>
            <Box x={x} y={60} w={280} h={56} label={`Expert ${c.id}`} sub={c.theme} tone={tone} size={20} fill={0.14} />
            {c.ctx.map((s, i) => (
              <In key={s} t={io(p, 0.2 + k * 0.12 + i * 0.04, 0.3 + k * 0.12 + i * 0.04)}>
                <Txt x={x + 140} y={150 + i * 40} size={16} anchor="middle" mono>{s}</Txt>
              </In>
            ))}
          </In>
        )
      })}
      <In t={io(p, 0.85, 0.95)}><Txt x={480} y={370} size={14} anchor="middle" tone="muted">Theme labels are my reading; the paper describes expert 752 as “a” introducing an object about importance or leadership.</Txt></In>
    </g>
  )
}

// ---------- module ----------

const scenes: Scene[] = [
  { title: 'Title', View: Intro, ms: 6500, say: 'Outrageously Large Neural Networks, from Google Brain in 2017. It introduced the sparsely gated mixture-of-experts layer: thousands of small networks, of which each word uses only a few.' },
  { title: 'Dense cost', View: Dense, say: 'In a normal network every weight works on every input. A bigger model costs more for every single word, and when the model and the data grow together, training cost grows roughly with the square. The goal is more capacity without more compute per word.' },
  { title: 'Why it was hard', View: Obstacles, say: 'The idea had a name, conditional computation: run only part of the network for each input. It had never paid off. GPUs are bad at branching, batches shrink when you split them, networks are slow next to GPUs, extra losses are needed, and the datasets were too small to need big models.' },
  { title: 'The MoE layer', View: MoELayer, say: 'The layer is a set of experts, each a small feed-forward network, plus a gating network. The gate gives every expert a weight, and almost all the weights are zero. Only experts with a non-zero weight run, and their outputs are added up, weighted by the gate.' },
  { title: 'Noisy top-k gating', View: Gating, say: 'Here is the gate step by step. Multiply the input by a weight matrix to get one score per expert. Add Gaussian noise, with a scale the network learns. Keep the top k scores, set the rest to minus infinity, and take a softmax, so the losers get exactly zero.' },
  { title: 'Every position', View: Sentence, say: 'In the paper the MoE sits between two LSTM layers and runs at every position in the text. Each word can pick a different pair of experts. Because it is the same layer at every position, all time steps can go to the experts as one big batch.' },
  { title: 'Rich get richer', View: RichGetRicher, say: 'Left alone, the gate collapses. A few experts get picked slightly more, so they train faster, get better, and get picked even more. With no balancing at all, the busiest expert in the paper\'s test carried almost eighteen times the average load.' },
  { title: 'Balancing losses', View: Balance, say: 'The fix is two extra losses. Importance is the total gate weight each expert gets in a batch, and the loss is the squared coefficient of variation of those totals. Equal importance can still hide unequal counts, so a second loss balances the load. With either one, perplexity drops from 39.8 to about 35.6.' },
  { title: 'Shrinking batch', View: ShrinkingBatch, say: 'Sparsity has a cost. With n experts and k picked per example, each expert sees only k over n of the batch, which wastes a GPU. The fix is to copy the ordinary layers on every GPU but keep one shared copy of each expert. Each expert then collects its examples from all the GPUs.' },
  { title: 'Hierarchical MoE', View: Hierarchical, say: 'With thousands of experts, one gate choosing among all of them gets expensive. So the paper adds a second level. A primary gate picks two groups, and each group\'s own gate picks two experts inside it. The 4096-expert model used 16 groups, one per GPU, so four experts per word.' },
  { title: '1B Word results', View: Results1B, say: 'On the one billion word benchmark, compute was held at about eight million operations per word while experts were added. Perplexity fell from about 45 to 34.1, which is 24 percent lower. A bigger-budget MoE reached 28.0, against 34.7 for the best published model at similar compute.' },
  { title: '137B parameters', View: Results100B, say: 'On a 100 billion word corpus they went to 131 thousand experts and 137 billion parameters. Perplexity kept falling up to 65 thousand experts, 39 percent below the baseline, then got slightly worse. The widening gap between the two curves says capacity pays off most when there is lots of data.' },
  { title: 'Translation', View: Translation, say: 'In translation, a model with 2048 experts per MoE layer beat Google\'s GNMT: 40.56 BLEU on English to French, and 26.03 on English to German. It has 8.7 billion parameters but fewer operations per word. A single multilingual MoE beat multilingual GNMT on 11 of 12 language pairs.' },
  { title: 'Takeaways', View: Takeaways, say: 'Four things to keep. Parameters and compute are now separate numbers. Memory still pays for every expert, so serving spreads experts across GPUs. Balancing experts is a hot-shard problem. And later models, like Switch Transformer and Mixtral, moved this layer into the Transformer.' },
]

export const deck = { title: 'Outrageously Large Neural Networks', subtitle: 'The sparsely-gated Mixture-of-Experts layer, scene by scene', scenes }

export const figures: PaperModule['figures'] = {
  'dense-cost': { caption: 'A dense layer uses every weight for every token, so compute grows with size. Conditional computation aims for the flat line.', ms: 7500, h: 540, View: Dense },
  'moe-layer': { caption: 'The gate gives each expert a weight, almost all zero. Only the chosen experts run; their outputs are summed by weight (illustrative weights).', ms: 8000, h: 540, View: MoELayer },
  'noisy-top-k': { caption: 'Noisy top-k gating: scores, plus learned Gaussian noise, keep the top k, −∞ for the rest, softmax (made-up scores).', ms: 9000, h: 540, View: Gating },
  'every-position': { caption: 'The same MoE runs at every position between two LSTM layers; each word picks its own experts (illustrative routes).', ms: 8500, h: 540, View: Sentence },
  'rich-get-richer': { caption: 'Without a balancing loss the gate keeps favouring the same experts. In the paper the busiest expert got 17.8× the average load.', ms: 8000, h: 540, View: RichGetRicher },
  'balancing-losses': { caption: 'Importance and load losses, and Table 6: any balancing loss brings perplexity from 39.8 to about 35.6.', ms: 9000, h: 540, View: Balance },
  'shrinking-batch': { caption: 'Naive: each expert copy sees k·b/n examples. Shared, sharded experts collect k·b·d/n from all GPUs (small illustrative numbers).', ms: 9000, h: 540, View: ShrinkingBatch },
  'hierarchical': { caption: 'A primary gate picks groups, each group gate picks experts. Output weight is the product of both gates.', ms: 8000, h: 540, View: Hierarchical },
  'specialists': { caption: 'Experts specialise: contexts where three experts had the highest gate value, from the paper\'s Table 9.', ms: 6500, h: 390, View: Specialists },
  'results-1b': { caption: '1 Billion Word benchmark at fixed compute: more experts, lower perplexity (Table 7 and Table 1).', ms: 7500, h: 540, View: Results1B },
  'results-100b': { caption: 'Test perplexity vs number of experts on 100B words (Table 8). The 100B-word curve keeps improving to 68.9B parameters.', ms: 8000, h: 540, View: Results100B },
  'results-translation': { caption: 'WMT\'14 BLEU (Tables 2 and 3) and the multilingual model (Table 5).', ms: 8000, h: 540, View: Translation },
}
