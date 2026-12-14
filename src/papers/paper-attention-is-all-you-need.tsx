// Animated explainer for "Attention Is All You Need" (Vaswani et al., 2017).
// Reference module for the paper series: see src/components/paper/kit.tsx for the helpers
// and docs/paper-explainers.md for how a module is put together.
import {
  Arrow, Bars, Box, Grid, In, Path, SceneHead, TitleCard, Token, Txt,
  io, lerp, seg, softmax, stagger, stepOf, tokenRow,
  type Frame, type PaperModule, type Scene,
} from '../components/paper/kit'

// ---------- shared data ----------

const SENT = ['The', 'animal', "didn't", 'cross', 'the', 'street', 'because', 'it', 'was', 'tired']
const IT = 7
// Raw query·key scores for "it" against every word (made up but plausible), d_k = 64 so √d_k = 8.
const RAW = [1.6, 22.4, 3.2, 6.4, 0.8, 12.8, 4.0, 9.6, 2.4, 14.4]
const SCALED = RAW.map(v => v / 8)
const W = softmax(SCALED)

// A plausible 10x10 attention map: mostly local, with the "it" row from above.
const MAP = SENT.map((_, i) => {
  if (i === IT) return W
  const raw = SENT.map((__, j) => (j === i ? 2.2 : 0) + (j === i - 1 ? 1.4 : 0) + (j === 1 ? 0.8 : 0) + (j > i ? -0.6 : 0))
  return softmax(raw)
})

// ---------- scenes ----------

function Intro({ p }: Frame) {
  // faint arcs between random word pairs behind the title
  const arcs = [[90, 870], [180, 640], [300, 760], [120, 420], [520, 880]]
  return (
    <g>
      {arcs.map(([a, b], i) => (
        <Path key={i} d={`M${a},470 Q${(a + b) / 2},${380 - i * 18} ${b},470`} draw={io(p, 0.1 + i * 0.08, 0.5 + i * 0.08)} tone="accent" width={1.5} o={0.35} />
      ))}
      <TitleCard p={p} kicker="Vaswani et al. · Google · NeurIPS 2017" title="Attention Is All You Need"
        lines={['Drop recurrence. Let every word look at every other word.', 'The architecture inside every LLM you use today.']} />
    </g>
  )
}

function Sequential({ p }: Frame) {
  const words = ['The', 'cat', 'sat', 'on', 'the', 'mat']
  const xs = words.map((_, i) => 200 + i * 120)
  const k = stepOf(seg(p, 0.08, 0.55), words.length)
  const rnnOn = p > 0.08
  const par = io(p, 0.6, 0.8)
  return (
    <g>
      <SceneHead p={p} kicker="The problem" title="RNNs read one word at a time" />
      <Txt x={60} y={170} size={18} tone="muted" mono>RNN</Txt>
      {words.map((w, i) => (
        <g key={w + i}>
          <Token x={xs[i] - 40} y={120} w={80} text={w} tone={rnnOn && i <= k ? 'b' : 'muted'} fill={rnnOn && i <= k ? 0.2 : 0.05} />
          <circle cx={xs[i]} cy={220} r={20} fill="var(--pv-b)" fillOpacity={rnnOn && i <= k ? 0.75 : 0.08} stroke="var(--pv-b)" />
          <Txt x={xs[i]} y={220} size={14} anchor="middle" mono>h{i + 1}</Txt>
          <Arrow x1={xs[i]} y1={162} x2={xs[i]} y2={198} draw={rnnOn && i <= k ? 1 : 0} tone="b" width={1.5} />
          {i > 0 && <Arrow x1={xs[i - 1] + 22} y1={220} x2={xs[i] - 22} y2={220} draw={rnnOn && i <= k ? 1 : 0} tone="b" />}
        </g>
      ))}
      <Txt x={xs[k]} y={268} size={16} anchor="middle" tone="b" mono>{rnnOn ? `step ${k + 1} of 6` : ''}</Txt>

      <Txt x={60} y={318} size={18} tone="muted" mono>Transformer</Txt>
      {words.map((w, i) => <Token key={'t' + i} x={xs[i] - 40} y={330} w={80} text={w} tone={par > 0 ? 'accent' : 'muted'} fill={par > 0 ? 0.2 : 0.05} />)}
      {par > 0 && words.map((_, i) => words.map((__, j) => i < j && (
        <Path key={`${i}-${j}`} d={`M${xs[i]},${372} Q${(xs[i] + xs[j]) / 2},${372 + 30 + (j - i) * 18} ${xs[j]},${372}`} draw={par} tone="accent" width={1.2} o={0.55} />
      )))}
      <In t={io(p, 0.78, 0.9)}><Txt x={900} y={470} size={18} anchor="end" tone="accent" mono>all words, 1 step</Txt></In>
      <In t={io(p, 0.85, 0.97)}><Txt x={480} y={515} size={19} anchor="middle" tone="muted">Sequential steps: O(n) for an RNN, O(1) for self-attention. GPUs love the second one.</Txt></In>
    </g>
  )
}

function LongRange({ p }: Frame) {
  const row = tokenRow(SENT, 480, 17, 8)
  const cx = (i: number) => row[i][0] + row[i][1] / 2
  const hops = io(p, 0.1, 0.5)
  const direct = io(p, 0.55, 0.75)
  return (
    <g>
      <SceneHead p={p} kicker="The problem" title="Far-apart words struggle to meet" />
      {SENT.map((w, i) => (
        <Token key={i} x={row[i][0]} y={250} w={row[i][1]} text={w} size={17}
          tone={i === 1 || i === IT ? 'accent' : 'ink'} fill={i === 1 || i === IT ? 0.22 : 0.06} />
      ))}
      <Txt x={48} y={130} size={18} tone="b">RNN: "animal" must pass through every word in between</Txt>
      {[1, 2, 3, 4, 5, 6].map((i, n) => {
        const t = seg(hops, n / 6, (n + 1) / 6)
        return <Path key={i} d={`M${cx(i)},245 Q${(cx(i) + cx(i + 1)) / 2},195 ${cx(i + 1)},245`} draw={t} tone="b" width={2.5} o={1 - n * 0.13} />
      })}
      <In t={io(p, 0.45, 0.55)}><Txt x={cx(4)} y={180} size={16} anchor="middle" tone="b" mono>6 hops · the signal fades</Txt></In>
      <Txt x={48} y={420} size={18} tone="accent" o={direct}>Self-attention: "it" looks straight at "animal"</Txt>
      <Path d={`M${cx(IT)},295 Q${(cx(IT) + cx(1)) / 2},390 ${cx(1)},295`} draw={direct} tone="accent" width={4} />
      <In t={io(p, 0.72, 0.82)}><Txt x={(cx(IT) + cx(1)) / 2} y={365} size={16} anchor="middle" tone="accent" mono>1 hop</Txt></In>
      <In t={io(p, 0.85, 0.97)}><Txt x={480} y={500} size={19} anchor="middle" tone="muted">Path length between any two words drops from O(n) to O(1).</Txt></In>
    </g>
  )
}

function Vector({ x, y, tone, n = 6, t = 1, seed = 1 }: { x: number; y: number; tone: 'a' | 'b' | 'c' | 'd' | 'accent'; n?: number; t?: number; seed?: number }) {
  return (
    <g opacity={t}>
      {Array.from({ length: n }, (_, i) => {
        const v = (Math.sin(seed * 12.9 + i * 7.3) + 1) / 2
        return <rect key={i} x={x} y={y + i * 22} width={30} height={20} rx={3} fill={`var(--pv-${tone})`} fillOpacity={0.15 + v * 0.75} />
      })}
    </g>
  )
}

function QKV({ p }: Frame) {
  const items = [
    { tone: 'b' as const, name: 'Query  q', w: 'W_Q', say: 'what am I looking for?', y: 130 },
    { tone: 'c' as const, name: 'Key  k', w: 'W_K', say: 'what do I contain?', y: 260 },
    { tone: 'd' as const, name: 'Value  v', w: 'W_V', say: 'what I hand over if picked', y: 390 },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="The mechanism" title="Each word makes a query, a key and a value" />
      <In t={io(p, 0.02, 0.12)}>
        <Token x={80} y={230} text="it" size={22} tone="accent" w={80} h={48} />
        <Vector x={105} y={300} tone="accent" seed={3} />
        <Txt x={120} y={450} size={15} anchor="middle" tone="muted">embedding x</Txt>
      </In>
      {items.map((it, i) => {
        const t = io(p, 0.15 + i * 0.2, 0.32 + i * 0.2)
        return (
          <g key={it.name}>
            <Arrow x1={170} y1={254} x2={420} y2={it.y + 44} draw={t} tone={it.tone} width={2} />
            <In t={t}><Box x={260} y={lerp(254, it.y + 44, 0.45) - 18} w={64} h={34} label={it.w} tone={it.tone} size={15} mono /></In>
            <In t={t} dx={-20} dy={0}>
              <Vector x={430} y={it.y} tone={it.tone} seed={i + 5} n={4} />
              <Txt x={490} y={it.y + 28} size={22} weight={600} tone={it.tone}>{it.name}</Txt>
              <Txt x={490} y={it.y + 62} size={18} tone="muted" italic>"{it.say}"</Txt>
            </In>
          </g>
        )
      })}
      <In t={io(p, 0.85, 0.97)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Three learned matrices turn one embedding into three roles. All words do this in parallel.</Txt></In>
    </g>
  )
}

function Scores({ p }: Frame) {
  const y0 = 128, rh = 36
  const lines = io(p, 0.05, 0.3)
  const scale = io(p, 0.36, 0.5)
  const soft = io(p, 0.58, 0.85)
  return (
    <g>
      <SceneHead p={p} kicker="The mechanism" title={'"it" scores every key, then softmax'} />
      <Token x={60} y={y0 + IT * rh - 4} text="q(it)" tone="b" w={90} />
      {SENT.map((w, i) => {
        const y = y0 + i * rh
        const draw = stagger(lines, i, SENT.length, 0, 1, 0.4)
        const val = lerp(RAW[i], SCALED[i], scale)
        return (
          <g key={i}>
            <Path d={`M150,${y0 + IT * rh + 16} C230,${y0 + IT * rh + 16} 230,${y + 16} 300,${y + 16}`} draw={draw} tone="b" width={1.2} o={0.6} />
            <Token x={305} y={y} text={`k(${w})`} tone="c" w={150} h={32} size={15} o={draw > 0 ? 1 : 0.3} />
            <In t={draw}><Txt x={540} y={y + 16} size={17} mono anchor="end" tone={i === 1 ? 'accent' : 'ink'}>{val.toFixed(scale > 0.5 ? 2 : 1)}</Txt></In>
            <rect x={570} y={y + 4} width={Math.max(0, W[i] * 560 * soft)} height={24} rx={4} fill="var(--pv-accent)" fillOpacity={0.85} />
            {soft > 0.6 && <Txt x={580 + W[i] * 560 * soft} y={y + 16} size={15} mono>{(W[i] * 100).toFixed(0)}%</Txt>}
          </g>
        )
      })}
      <In t={io(p, 0.03, 0.1)}><Txt x={540} y={y0 - 22} size={15} anchor="end" tone="muted" mono>q·k</Txt></In>
      <In t={scale}><Txt x={540} y={y0 - 22} size={15} anchor="end" tone="accent" mono>q·k / √64</Txt></In>
      <In t={soft}><Txt x={570} y={y0 - 22} size={15} tone="accent" mono>softmax → weights (sum to 1)</Txt></In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={520} size={18} anchor="middle" tone="muted">Dividing by √d_k keeps big dot products from pushing softmax to all-or-nothing.</Txt></In>
    </g>
  )
}

function Blend({ p }: Frame) {
  const y0 = 118, rh = 38
  const flow = io(p, 0.1, 0.6)
  const out = io(p, 0.6, 0.78)
  return (
    <g>
      <SceneHead p={p} kicker="The mechanism" title="Blend the values by those weights" />
      {SENT.map((w, i) => {
        const y = y0 + i * rh
        return (
          <g key={i}>
            <Token x={80} y={y} text={`v(${w})`} tone="d" w={150} h={32} size={15} />
            <Txt x={262} y={y + 16} size={15} mono tone={i === 1 ? 'accent' : 'muted'}>× {W[i].toFixed(2)}</Txt>
            <Path d={`M340,${y + 16} C520,${y + 16} 560,300 700,300`} draw={flow} tone={i === 1 ? 'accent' : 'd'} width={0.6 + W[i] * 14} o={0.25 + W[i] * 1.2} />
          </g>
        )
      })}
      <In t={out} dx={-16} dy={0}>
        <Box x={705} y={258} w={170} h={84} label="new “it”" sub="Σ weight × value" tone="accent" size={22} fill={0.2} />
      </In>
      <In t={io(p, 0.8, 0.92)}>
        <Txt x={790} y={390} size={17} anchor="middle" tone="accent">mostly “animal”,</Txt>
        <Txt x={790} y={416} size={17} anchor="middle" tone="accent">some “tired”, “street”</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={520} size={18} anchor="middle" tone="muted">The output for “it” is now a context-aware vector: it knows what “it” refers to.</Txt></In>
    </g>
  )
}

function Matrix({ p }: Frame) {
  const cell = 30, gx = 330, gy = 140
  const fill = seg(p, 0.12, 0.7)
  return (
    <g>
      <SceneHead p={p} kicker="The mechanism" title="Every word at once: two matrix multiplies" />
      <In t={io(p, 0, 0.12)}>
        <Txt x={480} y={112} size={26} anchor="middle" mono weight={600}>Attention(Q, K, V) = softmax(QKᵀ / √dₖ) · V</Txt>
      </In>
      {SENT.map((w, i) => (
        <g key={i}>
          <Txt x={gx - 10} y={gy + 22 + i * (cell + 3) + cell / 2 - 7} size={14} anchor="end" mono tone={i === IT ? 'accent' : 'muted'}>{w}</Txt>
        </g>
      ))}
      <In t={io(p, 0.05, 0.15)}><Txt x={gx} y={gy + 6} size={13} tone="muted" mono>columns: the same 10 words, attended to</Txt></In>
      <Grid x={gx} y={gy + 22} rows={10} cols={10} cell={cell} value={(i, j) => MAP[i][j] * 1.8} show={fill} />
      <rect x={gx - 3} y={gy + 22 + IT * (cell + 3) - 3} width={10 * (cell + 3) + 3} height={cell + 6} rx={5} fill="none" stroke="var(--pv-accent)" strokeWidth={2} opacity={io(p, 0.7, 0.8)} />
      <In t={io(p, 0.72, 0.85)} dx={-12} dy={0}>
        <Txt x={690} y={gy + 22 + IT * (cell + 3) + cell / 2} size={16} tone="accent">← the row we just computed</Txt>
        <Txt x={690} y={240} size={16} tone="muted">each row: one word's weights</Txt>
        <Txt x={690} y={266} size={16} tone="muted">each row sums to 1</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={520} size={18} anchor="middle" tone="muted">One big QKᵀ product scores all pairs. Training processes the whole sentence in parallel.</Txt></In>
    </g>
  )
}

const HEADS = [
  { name: 'previous word', f: (i: number, j: number) => (j === i - 1 ? 1 : j === i ? 0.2 : 0) },
  { name: 'next word', f: (i: number, j: number) => (j === i + 1 ? 1 : j === i ? 0.2 : 0) },
  { name: 'same word', f: (i: number, j: number) => (i === j ? 1 : 0.05) },
  { name: 'subject', f: (_: number, j: number) => (j === 1 ? 0.9 : 0.08) },
  { name: 'broad context', f: () => 0.35 },
  { name: 'first token', f: (_: number, j: number) => (j === 0 ? 0.9 : 0.05) },
  { name: 'verb ↔ object', f: (i: number, j: number) => ((i === 3 && j === 5) || (i === 5 && j === 3) ? 1 : i === j ? 0.25 : 0.05) },
  { name: 'pronoun → noun', f: (i: number, j: number) => (i === 4 && j === 1 ? 1 : i === j ? 0.3 : 0.05) },
]

function MultiHead({ p }: Frame) {
  const c = 13
  return (
    <g>
      <SceneHead p={p} kicker="The mechanism" title="Multi-head: 8 attentions, each free to specialise" />
      {HEADS.map((h, k) => {
        const x = 60 + (k % 4) * 160, y = 120 + Math.floor(k / 4) * 200
        const t = stagger(p, k, 8, 0.05, 0.55, 0.35)
        return (
          <In key={k} t={t}>
            <Grid x={x} y={y} rows={6} cols={6} cell={c} gap={2} value={h.f} tone={(['a', 'b', 'c', 'd'] as const)[k % 4]} />
            <Txt x={x} y={y + 110} size={14} mono tone="muted">head {k + 1}</Txt>
            <Txt x={x} y={y + 132} size={14} tone="ink">{h.name}</Txt>
            <Arrow x1={x + 100} y1={y + 45} x2={700} y2={265} draw={io(p, 0.6, 0.72)} tone="rule" width={1} head={false} />
          </In>
        )
      })}
      <In t={io(p, 0.66, 0.76)}><Box x={700} y={225} w={110} h={80} label="Concat" sub="8 × 64 = 512" tone="accent" size={18} /></In>
      <Arrow x1={810} y1={265} x2={850} y2={265} draw={io(p, 0.74, 0.8)} tone="accent" />
      <In t={io(p, 0.76, 0.84)}><Box x={852} y={235} w={80} h={60} label="W_O" tone="accent" size={17} mono /></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Patterns are illustrative. In trained models, heads really do pick up roles like these.</Txt></In>
    </g>
  )
}

function Positions({ p }: Frame) {
  const x0 = 80, x1 = 620, mid = [170, 250, 330, 410]
  const freqs = [1, 0.45, 0.2, 0.08]
  const draw = io(p, 0.05, 0.4)
  const pos = lerp(0, 20, seg(p, 0.42, 0.9))
  const px = x0 + (pos / 20) * (x1 - x0)
  return (
    <g>
      <SceneHead p={p} kicker="The mechanism" title="Attention has no order, so add position signals" />
      {freqs.map((f, k) => {
        const pts = Array.from({ length: 121 }, (_, s) => { const q = (s / 120) * 20; return `${x0 + (q / 20) * (x1 - x0)},${mid[k] - Math.sin(q * f) * 28}` })
        return (
          <g key={k}>
            <Txt x={x0 - 12} y={mid[k]} size={13} anchor="end" mono tone="muted">dim {k * 2}</Txt>
            <Path d={'M' + pts.join(' L')} draw={draw} tone={(['a', 'b', 'c', 'd'] as const)[k]} width={2.2} />
            {p > 0.42 && <circle cx={px} cy={mid[k] - Math.sin(pos * f) * 28} r={6} fill={`var(--pv-${(['a', 'b', 'c', 'd'] as const)[k]})`} />}
          </g>
        )
      })}
      {p > 0.42 && <line x1={px} y1={125} x2={px} y2={450} stroke="var(--pv-ink)" strokeDasharray="4 4" opacity={0.5} />}
      {p > 0.42 && <Txt x={px} y={470} size={15} anchor="middle" mono>position {Math.round(pos)}</Txt>}
      <In t={io(p, 0.45, 0.6)} dx={20} dy={0}>
        <Box x={680} y={150} w={230} h={60} label="word embedding" tone="ink" size={17} />
        <Txt x={795} y={240} size={30} anchor="middle" tone="accent">+</Txt>
        <Box x={680} y={270} w={230} h={60} label="position signal" tone="accent" size={17} />
        <Txt x={795} y={360} size={30} anchor="middle" tone="muted">=</Txt>
        <Box x={680} y={390} w={230} h={60} label="input to layer 1" tone="b" size={17} />
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={17} anchor="middle" tone="muted">PE(pos, 2i) = sin(pos / 10000^(2i/d)): fast waves mark nearby order, slow waves mark far order.</Txt></In>
    </g>
  )
}

function Architecture({ p }: Frame) {
  const enc = ['Multi-head self-attention', 'Add & norm', 'Feed-forward', 'Add & norm']
  const dec = ['Masked self-attention', 'Add & norm', 'Cross-attention', 'Add & norm', 'Feed-forward', 'Add & norm']
  const ex = 120, dx = 540, bw = 300
  const ey = (i: number) => 370 - i * 46
  const dy = (i: number) => 430 - i * 46
  const tE = (i: number) => io(p, 0.05 + i * 0.05, 0.12 + i * 0.05)
  const tD = (i: number) => io(p, 0.28 + i * 0.05, 0.35 + i * 0.05)
  const pulse = seg(p, 0.72, 0.95)
  return (
    <g>
      <SceneHead p={p} kicker="The whole model" title="Encoder reads, decoder writes" />
      <rect x={ex - 16} y={ey(3) - 14} width={bw + 32} height={ey(0) - ey(3) + 64} rx={12} fill="none" stroke="var(--pv-rule)" strokeDasharray="6 5" opacity={tE(0)} />
      <rect x={dx - 16} y={dy(5) - 14} width={bw + 32} height={dy(0) - dy(5) + 64} rx={12} fill="none" stroke="var(--pv-rule)" strokeDasharray="6 5" opacity={tD(0)} />
      <In t={tE(0)}><Txt x={ex - 26} y={ey(1)} size={18} anchor="end" mono tone="muted">6×</Txt></In>
      <In t={tD(0)}><Txt x={dx + bw + 26} y={dy(2)} size={18} mono tone="muted">6×</Txt></In>
      {enc.map((b, i) => <In key={b + i} t={tE(i)}><Box x={ex} y={ey(i)} w={bw} h={36} label={b} size={15} tone={b.includes('attention') ? 'b' : b.includes('Feed') ? 'c' : 'muted'} fill={0.12} /></In>)}
      {dec.map((b, i) => <In key={b + i} t={tD(i)}><Box x={dx} y={dy(i)} w={bw} h={36} label={b} size={15} tone={b.includes('attention') ? (b.includes('Cross') ? 'accent' : 'b') : b.includes('Feed') ? 'c' : 'muted'} fill={0.12} /></In>)}
      <In t={tE(0)}><Txt x={ex + bw / 2} y={460} size={15} anchor="middle" tone="muted">source words + positions</Txt></In>
      <In t={tD(0)}><Txt x={dx + bw / 2} y={505} size={15} anchor="middle" tone="muted">output so far (shifted right) + positions</Txt></In>
      <Path d={`M${ex + bw / 2},${ey(3)} L${ex + bw / 2},${ey(3) - 40} L${dx - 40},${ey(3) - 40} L${dx - 40},${dy(2) + 18} L${dx},${dy(2) + 18}`} draw={io(p, 0.58, 0.7)} tone="accent" width={2.5} />
      <In t={io(p, 0.62, 0.72)}><Txt x={(ex + bw + dx) / 2 + 20} y={ey(3) - 56} size={14} anchor="middle" tone="accent" mono>keys + values from encoder</Txt></In>
      <In t={io(p, 0.6, 0.7)}><Box x={dx + 60} y={110} w={180} h={34} label="Linear → softmax" size={15} tone="accent" fill={0.2} /></In>
      <In t={io(p, 0.64, 0.72)}><Txt x={dx + 150} y={98} size={14} anchor="middle" tone="muted">next-token probabilities</Txt></In>
      {pulse > 0 && pulse < 1 && (() => {
        const pts: [number, number][] = [[ex + bw / 2, 460], [ex + bw / 2, ey(3) - 40], [dx - 40, ey(3) - 40], [dx - 40, dy(2) + 18], [dx + bw / 2, dy(2) + 18], [dx + bw / 2, 127]]
        const segs = pts.length - 1, f = pulse * segs, s = Math.min(segs - 1, Math.floor(f)), u = f - s
        return <circle cx={lerp(pts[s][0], pts[s + 1][0], u)} cy={lerp(pts[s][1], pts[s + 1][1], u)} r={8} fill="var(--pv-accent)" />
      })()}
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={530} size={16} anchor="middle" tone="muted">Base model: d_model 512, 8 heads, feed-forward 2048, 65M parameters.</Txt></In>
    </g>
  )
}

function Mask({ p }: Frame) {
  const words = ['<s>', 'The', 'cat', 'sat', 'down', '.']
  const cell = 46, gx = 240, gy = 150
  const k = stepOf(seg(p, 0.15, 0.8), words.length)
  return (
    <g>
      <SceneHead p={p} kicker="The whole model" title="The decoder's mask: no peeking at the future" />
      {words.map((w, i) => (
        <g key={i}>
          <Txt x={gx - 12} y={gy + i * (cell + 4) + cell / 2} size={15} anchor="end" mono tone={i === k ? 'accent' : 'muted'}>{w}</Txt>
          <Txt x={gx + i * (cell + 4) + cell / 2} y={gy - 16} size={14} anchor="middle" mono tone="muted">{w}</Txt>
        </g>
      ))}
      <Grid x={gx} y={gy} rows={6} cols={6} cell={cell} gap={4} value={(i, j) => (j <= i ? (i <= k ? 0.25 + 0.6 / (i + 1) : 0.1) : 0)}
        tone="accent" label={(i, j) => (j > i ? '−∞' : '')} show={io(p, 0, 0.12)} />
      <rect x={gx - 3} y={gy + k * (cell + 4) - 3} width={6 * (cell + 4) + 2} height={cell + 6} rx={6} fill="none" stroke="var(--pv-accent)" strokeWidth={2.5} opacity={p > 0.15 ? 1 : 0} />
      <In t={io(p, 0.15, 0.25)} dx={16} dy={0}>
        <Txt x={600} y={200} size={19}>Generating word {k + 1}:</Txt>
        <Txt x={600} y={235} size={19} tone="accent" mono>{words.slice(0, k + 1).join(' ')} ▍</Txt>
        <Txt x={600} y={290} size={16} tone="muted">Scores above the diagonal are set to −∞</Txt>
        <Txt x={600} y={316} size={16} tone="muted">so softmax gives them weight 0.</Txt>
        <Txt x={600} y={370} size={16} tone="muted">Training: all positions at once.</Txt>
        <Txt x={600} y={396} size={16} tone="muted">Inference: one token per forward pass.</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">This is why GPT-style models are “decoder-only”: the masked half, stacked deep.</Txt></In>
    </g>
  )
}

function Results({ p }: Frame) {
  const t = io(p, 0.1, 0.45)
  const data = [
    { label: 'GNMT + RL', value: 24.6, tone: 'muted' as const },
    { label: 'ConvS2S', value: 25.16, tone: 'muted' as const },
    { label: 'MoE', value: 26.03, tone: 'muted' as const },
    { label: 'ConvS2S ensemble', value: 26.36, tone: 'muted' as const },
    { label: 'Transformer base', value: 27.3, tone: 'b' as const },
    { label: 'Transformer big', value: 28.4, tone: 'accent' as const },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Results" title="Better translations at a fraction of the cost" />
      <Txt x={60} y={120} size={17} tone="muted">WMT 2014 English→German, BLEU (higher is better)</Txt>
      <g transform="translate(0,0)">
        <Bars x={40} y={140} w={620} data={data.map(d => ({ ...d, value: d.value - 20 }))} max={9} t={t} row={46} labelW={200} fmt={v => (v + 20).toFixed(1)} />
      </g>
      <Txt x={240} y={430} size={13} tone="muted" mono o={t}>(axis starts at 20)</Txt>
      <In t={io(p, 0.5, 0.65)} dx={20} dy={0}>
        <Box x={680} y={140} w={240} h={110} tone="accent" fill={0.12} />
        <Txt x={800} y={175} size={40} anchor="middle" weight={650} tone="accent" mono>41.8</Txt>
        <Txt x={800} y={220} size={15} anchor="middle" tone="muted">BLEU English→French,</Txt>
        <Txt x={800} y={240} size={15} anchor="middle" tone="muted">best single model</Txt>
      </In>
      <In t={io(p, 0.62, 0.78)} dx={20} dy={0}>
        <Box x={680} y={270} w={240} h={150} tone="c" fill={0.12} />
        <Txt x={800} y={305} size={34} anchor="middle" weight={650} tone="c" mono>3.5 days</Txt>
        <Txt x={800} y={345} size={15} anchor="middle" tone="muted">on 8 P100 GPUs (big model)</Txt>
        <Txt x={800} y={375} size={15} anchor="middle" tone="muted">base model: 12 hours,</Txt>
        <Txt x={800} y={397} size={15} anchor="middle" tone="muted">3.3×10¹⁸ FLOPs</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={500} size={18} anchor="middle" tone="muted">The big model beat every earlier result, including ensembles, by over 2 BLEU.</Txt></In>
    </g>
  )
}

function Quadratic({ p }: Frame) {
  const steps = [4, 8, 16]
  const k = stepOf(seg(p, 0.05, 0.75), 3)
  const n = steps[k]
  const size = 300, cell = size / n
  return (
    <g>
      <SceneHead p={p} kicker="The price" title="Every pair costs: attention is O(n²)" />
      <g transform="translate(110,130)">
        {Array.from({ length: n * n }, (_, q) => {
          const i = Math.floor(q / n), j = q % n
          return <rect key={q} x={j * cell} y={i * cell} width={cell - 1.5} height={cell - 1.5} rx={2} fill="var(--pv-accent)" fillOpacity={0.25 + ((i * 7 + j * 3) % 5) * 0.12} />
        })}
      </g>
      <Txt x={260} y={460} size={17} anchor="middle" mono>{n} tokens → {n * n} scores</Txt>
      <In t={io(p, 0.1, 0.2)} dx={16} dy={0}>
        {steps.map((s, i) => (
          <Txt key={s} x={520} y={180 + i * 50} size={22} mono tone={i === k ? 'accent' : 'muted'} weight={i === k ? 650 : 400}>
            {String(s).padStart(2, ' ')} tokens  →  {String(s * s).padStart(3, ' ')} pairs
          </Txt>
        ))}
        <Txt x={520} y={350} size={18}>Double the context → 4× the attention work.</Txt>
      </In>
      <In t={io(p, 0.78, 0.9)} dx={16} dy={0}>
        <Txt x={520} y={395} size={16} tone="muted">Why long context is priced and limited,</Txt>
        <Txt x={520} y={420} size={16} tone="muted">and why KV caches and FlashAttention exist.</Txt>
      </In>
    </g>
  )
}

function Takeaways({ p }: Frame) {
  const cards = [
    ['Every LLM is this', 'GPT = decoder stack, BERT = encoder stack, T5 = both.'],
    ['Parallel training', 'Whole sequences in one pass: this is what let models scale.'],
    ['Serial generation', 'One forward pass per output token: your latency per token.'],
    ['Quadratic cost', 'n² attention: context windows have limits and prices.'],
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
      <In t={io(p, 0.75, 0.9)}><Txt x={480} y={500} size={18} anchor="middle" tone="muted">Next in the series: BERT, which keeps only the encoder.</Txt></In>
    </g>
  )
}

// ---------- module ----------

const scenes: Scene[] = [
  { title: 'Title', View: Intro, ms: 6000, say: 'Attention Is All You Need, from Google in 2017. It introduced the Transformer, and every large language model you use today is built on it.' },
  { title: 'One word at a time', View: Sequential, say: 'Before 2017, translation models were recurrent networks. They read a sentence one word at a time, passing a hidden state along. Step six cannot start until step five finishes, so a GPU sits mostly idle. A Transformer looks at all the words in a single step.' },
  { title: 'Far-apart words', View: LongRange, say: 'Recurrence also hurts long-range links. For "it" to learn that it means "the animal", the information has to survive six hops through the hidden state, fading at each one. With self-attention, "it" looks straight at "animal" in one hop.' },
  { title: 'Query, key, value', View: QKV, say: 'Here is the mechanism. Every word embedding is multiplied by three learned matrices. The query says what this word is looking for. The key says what this word contains. The value is what it hands over if it gets picked.' },
  { title: 'Scores and softmax', View: Scores, say: 'The query for "it" is compared with every key using a dot product. The scores are divided by the square root of the key size, which is eight here, so softmax stays smooth. Softmax turns them into weights that add up to one. "Animal" wins.' },
  { title: 'Blend the values', View: Blend, say: 'The output for "it" is the weighted sum of all the value vectors. Most of it comes from "animal", with a little from "tired" and "street". The new vector for "it" now carries what it refers to.' },
  { title: 'The attention matrix', View: Matrix, say: 'Do this for every word at once and you get a matrix: one row of weights per word. The whole thing is two matrix multiplications, softmax of Q K transpose over root d k, times V. That is the formula on every Transformer slide.' },
  { title: 'Multi-head attention', View: MultiHead, say: 'One attention pattern is not enough, so the paper runs eight heads in parallel, each with its own smaller projections of 64 dimensions. Heads specialise: one tracks the previous word, another links pronouns to nouns. Their outputs are concatenated and mixed by one more matrix.' },
  { title: 'Positional encoding', View: Positions, say: 'Attention treats the input as a set, so word order would be lost. The paper adds a position signal to each embedding: sine and cosine waves of different frequencies. Fast waves distinguish neighbours, slow waves distinguish distant positions.' },
  { title: 'The full architecture', View: Architecture, say: 'The full model stacks six encoder layers and six decoder layers. Each layer is attention plus a feed-forward network, with residual connections and layer norm. The decoder also attends to the encoder output, which is how the translation looks at the source sentence.' },
  { title: 'The causal mask', View: Mask, say: 'The decoder must not see future words while it learns to predict them. A mask sets every score above the diagonal to minus infinity, so those weights become zero. Training still runs on all positions at once, but generation produces one token per forward pass.' },
  { title: 'Results', View: Results, say: 'The results: 28.4 BLEU on English to German, more than two points above the best earlier systems, ensembles included. 41.8 on English to French. The big model trained in three and a half days on eight GPUs, far cheaper than its rivals.' },
  { title: 'The n² price', View: Quadratic, say: 'The catch: every token scores every other token, so the work grows with the square of the length. Double the context and attention costs four times as much. That is why long context windows are limited and priced, and why tricks like KV caching and FlashAttention exist.' },
  { title: 'Takeaways', View: Takeaways, say: 'Four things to keep. Every LLM is this architecture. Training is parallel, which is what allowed scale. Generation is serial, one token per pass. And attention cost grows quadratically with context.' },
]

export const deck = { title: 'Attention Is All You Need', subtitle: 'The Transformer, scene by scene', scenes }

export const figures: PaperModule['figures'] = {
  'sequential-vs-parallel': { caption: 'An RNN needs one step per word. Self-attention connects every pair of words in a single step.', ms: 7000, h: 540, View: Sequential },
  'long-range': { caption: 'In an RNN, "animal" reaches "it" through six fading hops. Attention links them directly.', ms: 6500, h: 540, View: LongRange },
  'qkv': { caption: 'Three learned matrices turn each embedding into a query, a key and a value.', ms: 6000, h: 540, View: QKV },
  'scores-softmax': { caption: 'Query · key for every word, scaled by √d_k, then softmax. Weights for "it" (made-up scores).', ms: 8000, h: 540, View: Scores },
  'blend-values': { caption: 'The new vector for "it" is the weight-blended sum of all the value vectors.', ms: 6500, h: 540, View: Blend },
  'attention-matrix': { caption: 'Every row is one word attending to all the others. The whole matrix is softmax(QKᵀ/√dₖ).', ms: 7000, h: 540, View: Matrix },
  'multi-head': { caption: 'Eight heads learn different patterns (illustrative), then get concatenated and mixed by W_O.', ms: 7000, h: 540, View: MultiHead },
  'positional-encoding': { caption: 'Sine waves of different frequencies give every position a unique fingerprint.', ms: 8000, h: 540, View: Positions },
  'architecture': { caption: 'Six encoder layers, six decoder layers. Cross-attention lets the decoder read the encoded source.', ms: 9000, h: 540, View: Architecture },
  'causal-mask': { caption: 'Future positions get −∞ before softmax, so each word only sees the words before it.', ms: 7000, h: 540, View: Mask },
  'quadratic-cost': { caption: 'Doubling the tokens quadruples the attention scores.', ms: 6000, h: 540, View: Quadratic },
}
