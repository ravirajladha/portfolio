// Animated explainer for "Billion-scale Similarity Search with GPUs" (Johnson, Douze, Jégou, 2017),
// the paper behind the Faiss library. Part 6 of the paper series.
// See src/components/paper/kit.tsx for the helpers and docs/paper-explainers.md for the rules.
import {
  Arrow, Bars, Box, Grid, In, Path, SceneHead, Txt,
  clamp, io, lerp, seg, stagger, stepOf,
  type Frame, type PaperModule, type Scene, type Tone,
} from '../components/paper/kit'

// ---------- deterministic randomness ----------

function rand(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Pt = [number, number]
const d2 = (a: Pt, b: Pt) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2

// ---------- a 2D "embedding space" shared by several scenes ----------

const BOX = { x0: 60, y0: 108, x1: 600, y1: 482 }

const POINTS: Pt[] = (() => {
  const r = rand(11)
  const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r())
  const centres: Pt[] = [[140, 170], [300, 150], [470, 180], [530, 330], [390, 300], [220, 300], [130, 420], [330, 430], [500, 440]]
  const pts: Pt[] = []
  for (let i = 0; i < 150; i++) {
    const c = centres[i % centres.length]
    const x = clamp(c[0] + gauss() * 42, BOX.x0 + 12, BOX.x1 - 12)
    const y = clamp(c[1] + gauss() * 34, BOX.y0 + 12, BOX.y1 - 12)
    pts.push([x, y])
  }
  return pts
})()

// k-means, as the paper trains its coarse quantizer q1 (here with 9 centroids in 2D)
const NLIST = 9
const CENTS: Pt[] = (() => {
  let c: Pt[] = []
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) c.push([BOX.x0 + 90 + j * 180, BOX.y0 + 62 + i * 125])
  for (let it = 0; it < 20; it++) {
    const sum = c.map(() => [0, 0, 0])
    for (const p of POINTS) {
      let best = 0
      for (let k = 1; k < c.length; k++) if (d2(p, c[k]) < d2(p, c[best])) best = k
      sum[best][0] += p[0]; sum[best][1] += p[1]; sum[best][2] += 1
    }
    c = c.map((old, k) => (sum[k][2] ? [sum[k][0] / sum[k][2], sum[k][1] / sum[k][2]] : old))
  }
  return c
})()

const nearestCent = (p: Pt) => { let b = 0; for (let k = 1; k < CENTS.length; k++) if (d2(p, CENTS[k]) < d2(p, CENTS[b])) b = k; return b }
const ASSIGN = POINTS.map(nearestCent)

// Voronoi cell of centroid i, clipped to the box: intersect half-planes (Sutherland-Hodgman).
function cellPoly(i: number): Pt[] {
  let poly: Pt[] = [[BOX.x0, BOX.y0], [BOX.x1, BOX.y0], [BOX.x1, BOX.y1], [BOX.x0, BOX.y1]]
  const ci = CENTS[i]
  CENTS.forEach((cj, j) => {
    if (j === i) return
    const nx = cj[0] - ci[0], ny = cj[1] - ci[1]
    const mx = (ci[0] + cj[0]) / 2, my = (ci[1] + cj[1]) / 2
    const side = (p: Pt) => (p[0] - mx) * nx + (p[1] - my) * ny // <= 0 means closer to ci
    const out: Pt[] = []
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k], b = poly[(k + 1) % poly.length]
      const sa = side(a), sb = side(b)
      if (sa <= 0) out.push(a)
      if ((sa <= 0) !== (sb <= 0)) {
        const t = sa / (sa - sb)
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
      }
    }
    poly = out
  })
  return poly
}
const CELLS = CENTS.map((_, i) => cellPoly(i))
const polyD = (p: Pt[]) => 'M' + p.map(q => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' L') + ' Z'

// The query sits near a border between its own cell and the next one, so one probe is not enough.
const QUERY: Pt = (() => {
  const c0 = 4
  let other = 0
  CENTS.forEach((c, k) => { if (k !== c0 && d2(c, CENTS[c0]) < d2(CENTS[other], CENTS[c0])) other = k })
  return [lerp(CENTS[c0][0], CENTS[other][0], 0.44), lerp(CENTS[c0][1], CENTS[other][1], 0.44) + 6]
})()
const KNN = 5
const TRUE_NN = POINTS.map((p, i) => [d2(p, QUERY), i]).sort((a, b) => a[0] - b[0]).slice(0, KNN).map(v => v[1])
const PROBE_ORDER = CENTS.map((c, k) => [d2(c, QUERY), k]).sort((a, b) => a[0] - b[0]).map(v => v[1])
const foundWith = (nprobe: number) => TRUE_NN.filter(i => PROBE_ORDER.slice(0, nprobe).includes(ASSIGN[i])).length

const CAT: Tone[] = ['a', 'b', 'c', 'd']

function Dots({ t = 1, tone, by = false, dim = (_: number) => 1 }: { t?: number; tone?: Tone; by?: boolean; dim?: (i: number) => number }) {
  return (
    <g>
      {POINTS.map((p, i) => {
        const vis = clamp(t * POINTS.length - i)
        if (vis <= 0) return null
        const tn = tone ?? (by ? CAT[ASSIGN[i] % 4] : 'muted')
        return <circle key={i} cx={p[0]} cy={p[1]} r={4} fill={`var(--pv-${tn})`} opacity={vis * 0.85 * dim(i)} />
      })}
    </g>
  )
}

function Star({ x, y, r = 11, o = 1 }: { x: number; y: number; r?: number; o?: number }) {
  const pts = Array.from({ length: 10 }, (_, k) => {
    const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.45 : r
    return `${x + rr * Math.cos(a)},${y + rr * Math.sin(a)}`
  }).join(' ')
  return <polygon points={pts} fill="var(--pv-accent)" stroke="var(--pv-ink)" strokeWidth={1} opacity={o} />
}

/** Text with a backing plate in the stage colour, so it stays readable over a scatter of dots. */
function Tag({ x, y, text, anchor = 'start', tone = 'accent', size = 15 }: { x: number; y: number; text: string; anchor?: 'start' | 'end'; tone?: Tone; size?: number }) {
  const w = text.length * size * 0.62 + 10
  const left = anchor === 'end' ? x - w + 5 : x - 5
  return (
    <g>
      <rect x={left} y={y - size * 0.75} width={w} height={size * 1.5} rx={4} fill="var(--pv-stage)" opacity={0.85} />
      <Txt x={x} y={y} size={size} tone={tone} anchor={anchor} mono>{text}</Txt>
    </g>
  )
}

// ---------- scenes ----------

function Intro({ p }: Frame) {
  return (
    <g>
      <g opacity={0.35}>
        {POINTS.map((pt, i) => (
          <circle key={i} cx={pt[0] * 1.55 + 10} cy={pt[1] * 0.42 + 330} r={2.6} fill="var(--pv-muted)" opacity={clamp(io(p, 0, 0.5) * 150 - i)} />
        ))}
      </g>
      <In t={io(p, 0, 0.15)}><Txt x={480} y={110} size={18} tone="accent" anchor="middle" mono>Johnson, Douze, Jégou · Facebook AI Research · 2017</Txt></In>
      <In t={io(p, 0.05, 0.25)}>
        <Txt x={480} y={180} size={44} anchor="middle" weight={650}>Billion-scale Similarity Search</Txt>
        <Txt x={480} y={235} size={44} anchor="middle" weight={650}>with GPUs</Txt>
      </In>
      <In t={io(p, 0.25, 0.4)}><Txt x={480} y={300} size={22} tone="muted" anchor="middle">Find the nearest vectors among a billion, on a few GPUs.</Txt></In>
      <In t={io(p, 0.35, 0.5)}><Txt x={480} y={340} size={22} tone="muted" anchor="middle">Released as Faiss: the engine under vector search and RAG.</Txt></In>
    </g>
  )
}

function WhyNN({ p }: Frame) {
  const pts = io(p, 0.05, 0.3)
  const q = io(p, 0.32, 0.42)
  const ring = io(p, 0.42, 0.58)
  const far = d2(POINTS[TRUE_NN[KNN - 1]], QUERY) ** 0.5 + 8
  const uses = [
    { h: 'Search', b: 'images or documents like this one', tone: 'b' as Tone },
    { h: 'Recommendations', b: 'items near what you liked', tone: 'c' as Tone },
    { h: 'RAG retrieval', b: 'passages near the question', tone: 'd' as Tone },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="The problem" title="Embeddings turn “similar” into “nearby”" />
      <rect x={BOX.x0} y={BOX.y0} width={BOX.x1 - BOX.x0} height={BOX.y1 - BOX.y0} rx={10} fill="none" stroke="var(--pv-rule)" opacity={pts} />
      <Dots t={pts} />
      {TRUE_NN.map(i => <circle key={i} cx={POINTS[i][0]} cy={POINTS[i][1]} r={7} fill="none" stroke="var(--pv-accent)" strokeWidth={2.5} opacity={ring} />)}
      <circle cx={QUERY[0]} cy={QUERY[1]} r={far * ring} fill="var(--pv-accent)" fillOpacity={0.08} stroke="var(--pv-accent)" strokeDasharray="5 5" opacity={ring} />
      {q > 0 && <Star x={QUERY[0]} y={QUERY[1]} o={q} r={12} />}
      <In t={q}><Tag x={QUERY[0] - 18} y={QUERY[1] + 4} text="query x" anchor="end" /></In>
      <In t={pts}>
        <Txt x={630} y={455} size={13} tone="muted" mono>dots: stored vectors yᵢ, drawn in 2D.</Txt>
        <Txt x={630} y={475} size={13} tone="muted" mono>Real embeddings: 50 to 1000+ dims.</Txt>
      </In>
      {uses.map((u, i) => (
        <In key={u.h} t={stagger(p, i, 3, 0.55, 0.8, 0.5)} dx={16} dy={0}>
          <Box x={630} y={130 + i * 92} w={290} h={76} tone={u.tone} fill={0.1} />
          <Txt x={648} y={158 + i * 92} size={19} weight={650} tone={u.tone}>{u.h}</Txt>
          <Txt x={648} y={186 + i * 92} size={15} tone="muted">{u.b}</Txt>
        </In>
      ))}
      <In t={io(p, 0.8, 0.9)}><Txt x={775} y={412} size={18} anchor="middle" mono>L = k-argminᵢ ‖x − yᵢ‖²</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">All three are the same question: which k stored vectors are closest to this one?</Txt></In>
    </g>
  )
}

function BruteForce({ p }: Frame) {
  const t = io(p, 0.45, 0.72)
  return (
    <g>
      <SceneHead p={p} kicker="The problem" title="Brute force at a billion: too much work, too many bytes" />
      <In t={io(p, 0.05, 0.18)}>
        <Txt x={60} y={128} size={20} weight={650} tone="b">Work</Txt>
        <Txt x={60} y={162} size={17} tone="muted">Paper's SIFT1M test: 10⁴ queries × 10⁶ vectors × 128 dims</Txt>
      </In>
      <In t={io(p, 0.15, 0.28)}>
        <Txt x={60} y={200} size={26} mono tone="b" weight={600}>= 1.28 Tflop</Txt>
        <Txt x={270} y={200} size={17} tone="muted">under a second on one GPU</Txt>
      </In>
      <In t={io(p, 0.26, 0.38)}>
        <Txt x={60} y={240} size={17} tone="muted">At 10⁹ vectors: 1000× that, for every batch of queries.</Txt>
      </In>
      <In t={io(p, 0.4, 0.5)}>
        <Txt x={60} y={290} size={20} weight={650} tone="c">Memory (10⁹ vectors, 128 dims)</Txt>
      </In>
      <Bars x={30} y={310} w={880} max={512} t={t} row={44} labelW={290} fmt={v => `${Math.round(v)} GB`} data={[
        { label: 'float32: 10⁹ × 128 × 4 B', value: 512, tone: 'c' },
        { label: 'one GPU (paper: 4 to 32 GB)', value: 32, tone: 'muted' },
        { label: 'PQ codes: 10⁹ × 8 B', value: 8, tone: 'accent' },
      ]} />
      <In t={io(p, 0.74, 0.86)}><Txt x={320} y={460} size={13} tone="muted" mono>GB figures are my arithmetic from the sizes above</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Two problems. IVF cuts the work. Product quantization cuts the bytes.</Txt></In>
    </g>
  )
}

function IVF({ p }: Frame) {
  const pts = io(p, 0.04, 0.18)
  const cells = io(p, 0.2, 0.36)
  const q = io(p, 0.38, 0.46)
  const probe = p < 0.5 ? 0 : p < 0.7 ? 1 : 3
  const probed = PROBE_ORDER.slice(0, probe)
  const found = foundWith(probe)
  return (
    <g>
      <SceneHead p={p} kicker="Idea 1 · the inverted file (IVF)" title="Cluster first, then search only nearby cells" />
      {CELLS.map((c, k) => (
        <path key={k} d={polyD(c)} fill={`var(--pv-${CAT[k % 4]})`} fillOpacity={probed.includes(k) ? 0.22 : 0.05 * cells}
          stroke="var(--pv-rule)" strokeWidth={1.5} opacity={cells} />
      ))}
      <Dots t={pts} by={cells > 0.5} dim={i => (probe > 0 && !probed.includes(ASSIGN[i]) ? 0.35 : 1)} />
      {CENTS.map((c, k) => (
        <g key={k} opacity={cells}>
          <rect x={c[0] - 7} y={c[1] - 7} width={14} height={14} transform={`rotate(45 ${c[0]} ${c[1]})`} fill={`var(--pv-${CAT[k % 4]})`} stroke="var(--pv-ink)" strokeWidth={1.2} />
        </g>
      ))}
      {probe > 0 && TRUE_NN.map(i => {
        const hit = probed.includes(ASSIGN[i])
        return <circle key={i} cx={POINTS[i][0]} cy={POINTS[i][1]} r={8} fill="none" stroke={hit ? 'var(--pv-accent)' : 'var(--pv-ink)'} strokeWidth={2.5} strokeDasharray={hit ? undefined : '3 3'} />
      })}
      {q > 0 && <Star x={QUERY[0]} y={QUERY[1]} o={q} />}

      <In t={io(p, 0.04, 0.16)} dx={16} dy={0}>
        <Txt x={640} y={130} size={17} tone="muted">1. k-means on the data:</Txt>
        <Txt x={640} y={156} size={17} tone="muted">    nlist = {NLIST} centroids here</Txt>
      </In>
      <In t={io(p, 0.22, 0.34)} dx={16} dy={0}>
        <Txt x={640} y={198} size={17} tone="muted">2. each vector goes into the</Txt>
        <Txt x={640} y={224} size={17} tone="muted">    list of its nearest centroid</Txt>
      </In>
      <In t={io(p, 0.38, 0.48)} dx={16} dy={0}>
        <Txt x={640} y={266} size={17} tone="muted">3. query: rank the centroids,</Txt>
        <Txt x={640} y={292} size={17} tone="muted">    scan only nprobe lists</Txt>
      </In>
      {probe > 0 && (
        <g>
          <Txt x={640} y={345} size={24} mono weight={650} tone="accent">nprobe = {probe}</Txt>
          <Txt x={640} y={380} size={17}>true top-{KNN} found: <tspan fontWeight={700}>{found} of {KNN}</tspan></Txt>
          <Txt x={640} y={408} size={15} tone="muted">dashed rings: neighbours missed</Txt>
          <Txt x={640} y={432} size={15} tone="muted">scanned {probed.reduce((s, k) => s + ASSIGN.filter(a => a === k).length, 0)} of {POINTS.length} vectors</Txt>
        </g>
      )}
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Neighbours near a border live in the next cell. More probes, more recall, more work.</Txt></In>
    </g>
  )
}

// My own NumPy run (code is in the post): 50k clustered 64-d vectors, nlist = 256, 200 queries.
const TOY = [
  { nprobe: 1, recall: 0.71, scanned: 0.5 },
  { nprobe: 4, recall: 0.81, scanned: 2.1 },
  { nprobe: 16, recall: 0.89, scanned: 8.6 },
  { nprobe: 64, recall: 0.98, scanned: 33.2 },
]

function NprobeDial({ p }: Frame) {
  const x0 = 250, w = 560
  return (
    <g>
      <SceneHead p={p} kicker="Idea 1 · the knob" title="nprobe trades recall for speed" />
      <In t={io(p, 0.02, 0.12)}>
        <Txt x={x0} y={122} size={15} tone="accent" mono>recall@10 (share of the true top 10 found)</Txt>
        <Txt x={x0} y={144} size={15} tone="b" mono>share of the database scanned</Txt>
      </In>
      {TOY.map((r, i) => {
        const t = stagger(p, i, TOY.length, 0.1, 0.7, 0.45)
        const y = 178 + i * 76
        return (
          <g key={r.nprobe} opacity={t > 0 ? 1 : 0}>
            <Txt x={x0 - 20} y={y + 18} size={20} anchor="end" mono weight={600}>nprobe {r.nprobe}</Txt>
            <rect x={x0} y={y} width={w * r.recall * t} height={22} rx={4} fill="var(--pv-accent)" fillOpacity={0.85} />
            <Txt x={x0 + w * r.recall * t + 10} y={y + 11} size={16} mono>{(r.recall * t).toFixed(2)}</Txt>
            <rect x={x0} y={y + 28} width={w * (r.scanned / 100) * t} height={14} rx={3} fill="var(--pv-b)" fillOpacity={0.85} />
            <Txt x={x0 + w * (r.scanned / 100) * t + 10} y={y + 35} size={15} mono tone="b">{(r.scanned * t).toFixed(1)}%</Txt>
          </g>
        )
      })}
      <In t={io(p, 0.74, 0.86)}>
        <Txt x={x0} y={472} size={14} tone="muted" mono>My toy NumPy run (code in the post), not the paper:</Txt>
        <Txt x={x0} y={492} size={14} tone="muted" mono>50k clustered 64-d vectors, nlist = 256, 200 queries.</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={518} size={18} anchor="middle" tone="muted">The paper sweeps nprobe from 1 to 256 to trace its speed/accuracy curves.</Txt></In>
    </g>
  )
}

// Illustrative PQ code for one vector (8 sub-quantizers, 256 centroids each).
const CODE = [37, 201, 5, 142, 88, 19, 230, 64]

function PQ({ p }: Frame) {
  const split = io(p, 0.14, 0.3)
  const segW = lerp(100, 88, split), gap = lerp(0, 14, split)
  const sx = (j: number) => 80 + j * (segW + gap)
  const books = io(p, 0.32, 0.5)
  const codes = io(p, 0.52, 0.68)
  const r = rand(5)
  const stripes = Array.from({ length: 128 }, () => r())
  const dots = Array.from({ length: 8 }, () => Array.from({ length: 14 }, () => [r(), r()] as Pt))
  return (
    <g>
      <SceneHead p={p} kicker="Idea 2 · product quantization (PQ)" title="Cut the vector into slices, store one byte per slice" />
      <In t={io(p, 0.02, 0.12)}><Txt x={80} y={118} size={16} tone="muted" mono>y: 128 float32 = 512 bytes</Txt></In>
      <In t={split}><Txt x={880} y={118} size={16} tone="muted" mono anchor="end">8 slices × 16 dims</Txt></In>
      {Array.from({ length: 8 }, (_, j) => (
        <g key={j}>
          {Array.from({ length: 16 }, (_, s) => (
            <rect key={s} x={sx(j) + s * (segW / 16)} y={134} width={segW / 16 - 0.6} height={34} fill="var(--pv-b)" fillOpacity={(0.15 + stripes[j * 16 + s] * 0.7) * io(p, 0.02, 0.12)} />
          ))}
          <In t={split}><Txt x={sx(j) + segW / 2} y={184} size={14} anchor="middle" mono tone="muted">y{j + 1}</Txt></In>
          <Arrow x1={sx(j) + segW / 2} y1={194} x2={sx(j) + segW / 2} y2={222} draw={books} tone="muted" width={1.5} />
          <In t={books}>
            <rect x={sx(j)} y={226} width={segW} height={84} rx={8} fill="var(--pv-c)" fillOpacity={0.08} stroke="var(--pv-c)" strokeWidth={1.2} />
            {dots[j].map((dd, k) => (
              <circle key={k} cx={sx(j) + 10 + dd[0] * (segW - 20)} cy={236 + dd[1] * 64} r={k === 0 ? 6 : 3} fill={k === 0 ? 'var(--pv-accent)' : 'var(--pv-c)'} opacity={k === 0 ? codes > 0 ? 1 : 0.6 : 0.7} />
            ))}
          </In>
          <Arrow x1={sx(j) + segW / 2} y1={314} x2={sx(j) + segW / 2} y2={342} draw={codes} tone="accent" width={1.5} />
          <In t={codes}><Box x={sx(j) + segW / 2 - 30} y={346} w={60} h={38} label={String(CODE[j])} tone="accent" size={18} mono fill={0.18} /></In>
        </g>
      ))}
      <In t={io(p, 0.66, 0.78)}>
        <Txt x={80} y={416} size={20}>code(y) = <tspan className="pv-mono" fill="var(--pv-accent)">[{CODE.join(' ')}]</tspan>  · 8 bytes</Txt>
        <Txt x={80} y={448} size={17} tone="muted">512 → 8 bytes: 64× smaller. 256⁸ = 2⁶⁴ possible reconstructions.</Txt>
      </In>
      <In t={io(p, 0.4, 0.5)}><Txt x={80} y={478} size={14} tone="muted" mono>each slice has its own codebook: 256 centroids from k-means (a few drawn)</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Ids shown are illustrative. The paper's SIFT1B runs use exactly this: 8 bytes per vector.</Txt></In>
    </g>
  )
}

function ADC({ p }: Frame) {
  const fill = seg(p, 0.12, 0.42)
  const look = io(p, 0.46, 0.7)
  const r = rand(21)
  const T = Array.from({ length: 8 }, () => Array.from({ length: 256 }, () => r()))
  const vals = CODE.map((c, j) => T[j][c])
  const sum = vals.reduce((a, b) => a + b, 0)
  const x0 = 170, cw = 2, rowY = (j: number) => 140 + j * 34
  return (
    <g>
      <SceneHead p={p} kicker="Idea 2 · asymmetric distance (ADC)" title="Distances from lookup tables, never decompress" />
      <In t={io(p, 0.02, 0.1)}><Txt x={x0} y={120} size={14} tone="muted" mono>256 entries per table: ‖xⱼ − centroid‖² for every centroid of slice j</Txt></In>
      {T.map((row, j) => (
        <g key={j}>
          <In t={io(p, 0.02, 0.1)}><Txt x={x0 - 14} y={rowY(j) + 11} size={15} anchor="end" mono tone="b">x{j + 1} → T{j + 1}</Txt></In>
          {row.map((v, c) => (c / 256 < fill * 1.02 - j * 0.01 ? (
            <rect key={c} x={x0 + c * cw} y={rowY(j)} width={cw} height={22} fill="var(--pv-c)" fillOpacity={0.12 + v * 0.6} />
          ) : null))}
          {look > 0 && (
            <g opacity={clamp(look * 8 - j)}>
              <rect x={x0 + CODE[j] * cw - 3} y={rowY(j) - 3} width={cw + 6} height={28} fill="var(--pv-accent)" stroke="var(--pv-ink)" strokeWidth={1} />
              <Path d={`M${x0 + CODE[j] * cw + 4},${rowY(j) + 11} L700,${rowY(j) + 11}`} tone="accent" width={1} o={0.45} draw={1} />
              <Txt x={712} y={rowY(j) + 11} size={15} mono>T{j + 1}[{CODE[j]}]</Txt>
              <Txt x={850} y={rowY(j) + 11} size={15} mono anchor="end" tone="accent">{vals[j].toFixed(2)}</Txt>
            </g>
          )}
        </g>
      ))}
      <In t={io(p, 0.7, 0.8)}>
        <line x1={700} y1={rowY(8) - 4} x2={860} y2={rowY(8) - 4} stroke="var(--pv-rule)" strokeWidth={1.5} />
        <Txt x={712} y={rowY(8) + 14} size={16}>sum</Txt>
        <Txt x={850} y={rowY(8) + 14} size={18} mono anchor="end" weight={650} tone="accent">{sum.toFixed(2)}</Txt>
        <Txt x={x0} y={rowY(8) + 14} size={16} tone="muted">stored code [{CODE.join(' ')}] → 8 lookups + 8 adds</Txt>
      </In>
      <In t={io(p, 0.8, 0.9)}>
        <Txt x={x0} y={458} size={15} tone="muted" mono>explicit, n vectors: n·d multiply-adds</Txt>
        <Txt x={x0} y={480} size={15} tone="muted" mono>with tables: 256·d multiply-adds once, then n·b lookup-adds</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Asymmetric: the query stays exact, only the database is compressed. Values are illustrative.</Txt></In>
    </g>
  )
}

function IVFADC({ p }: Frame) {
  const c: Pt = [210, 300], y: Pt = [300, 236]
  const r = rand(3)
  const fine = Array.from({ length: 40 }, () => [c[0] + (r() - 0.5) * 220, c[1] + (r() - 0.5) * 220] as Pt)
  const steps = [
    { label: 'query x', tone: 'accent' as Tone },
    { label: 'q1: nprobe nearest centroids', tone: 'b' as Tone },
    { label: 'tables T1..Tb for x − c', tone: 'c' as Tone },
    { label: 'scan list: id + b-byte code', tone: 'd' as Tone },
    { label: 'k-select → top-k ids', tone: 'accent' as Tone },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Both ideas together · IVFADC" title="The cell picks the list, PQ encodes the leftover" />
      <In t={io(p, 0.02, 0.12)}><Txt x={60} y={118} size={20} mono>y ≈ q1(y) + q2(y − q1(y))</Txt></In>
      <rect x={60} y={150} width={330} height={300} rx={10} fill="none" stroke="var(--pv-rule)" opacity={io(p, 0.05, 0.15)} />
      <In t={io(p, 0.1, 0.22)}>
        <rect x={c[0] - 9} y={c[1] - 9} width={18} height={18} transform={`rotate(45 ${c[0]} ${c[1]})`} fill="var(--pv-b)" stroke="var(--pv-ink)" />
        <Txt x={c[0] - 16} y={c[1] + 26} size={15} tone="b" mono anchor="end">q1(y): centroid</Txt>
        <circle cx={y[0]} cy={y[1]} r={6} fill="var(--pv-ink)" />
        <Txt x={y[0] + 12} y={y[1] - 12} size={15} mono>y</Txt>
      </In>
      <Arrow x1={c[0]} y1={c[1]} x2={y[0] - 5} y2={y[1] + 4} draw={io(p, 0.22, 0.34)} tone="accent" width={2.5} />
      <In t={io(p, 0.28, 0.38)}><Txt x={262} y={296} size={15} tone="accent" mono>residual y − q1(y)</Txt></In>
      <In t={io(p, 0.38, 0.5)}>
        {fine.map((f, k) => <circle key={k} cx={f[0]} cy={f[1]} r={2.5} fill="var(--pv-c)" opacity={0.6} />)}
        <Txt x={75} y={432} size={14} tone="c" mono>PQ reconstructions of residuals (2D sketch)</Txt>
      </In>
      {steps.map((s, i) => {
        const t = stagger(p, i, steps.length, 0.45, 0.82, 0.5)
        return (
          <g key={s.label}>
            <In t={t} dx={16} dy={0}><Box x={470} y={140 + i * 66} w={420} h={46} label={s.label} tone={s.tone} size={17} fill={0.12} /></In>
            {i > 0 && <Arrow x1={680} y1={140 + i * 66 - 20} x2={680} y2={140 + i * 66 - 2} draw={t} tone="muted" width={1.5} />}
          </g>
        )
      })}
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Residuals are small, so the same 256 centroids per slice describe them more finely.</Txt></In>
    </g>
  )
}

function GEMM({ p }: Frame) {
  const row = stepOf(seg(p, 0.42, 0.62), 9)
  const sel = io(p, 0.42, 0.52)
  const r = rand(9)
  const D = Array.from({ length: 9 }, () => Array.from({ length: 13 }, () => r()))
  const gx = 400, gy = 176, cell = 15, gap = 2.5
  return (
    <g>
      <SceneHead p={p} kicker="The GPU part · exact distances" title="All distances at once: one matrix multiply" />
      <In t={io(p, 0.02, 0.12)}><Txt x={60} y={118} size={22} mono>‖x − y‖² = ‖x‖² + ‖y‖² − 2⟨x, y⟩</Txt></In>
      <In t={io(p, 0.12, 0.22)}>
        <Box x={60} y={176} w={50} h={157} label="X" sub="nq×d" tone="b" size={20} mono />
        <Txt x={132} y={200} size={26} anchor="middle" tone="muted">×</Txt>
        <Box x={155} y={176} w={200} h={52} label="Yᵀ" sub="d × ℓ" tone="c" size={20} mono />
        <Txt x={378} y={200} size={26} anchor="middle" tone="muted">=</Txt>
      </In>
      <In t={io(p, 0.2, 0.3)}><Txt x={gx} y={gy - 14} size={14} tone="muted" mono>D: nq × ℓ (one row per query)</Txt></In>
      <Grid x={gx} y={gy} rows={9} cols={13} cell={cell} gap={gap} value={(i, j) => D[i][j] * 0.7} tone="d" show={io(p, 0.22, 0.4)} />
      {sel > 0 && (
        <g opacity={sel}>
          <rect x={gx - 3} y={gy + row * (cell + gap) - 3} width={13 * (cell + gap) + 3} height={cell + 6} rx={4} fill="none" stroke="var(--pv-accent)" strokeWidth={2.5} />
          <Arrow x1={gx + 13 * (cell + gap) + 6} y1={gy + row * (cell + gap) + cell / 2} x2={660} y2={gy + 25} tone="accent" width={2} />
          <Box x={664} y={gy} w={250} h={50} label="k-select this row" sub="k smallest + their ids" tone="accent" size={20} fill={0.15} />
        </g>
      )}
      <In t={io(p, 0.6, 0.7)}>
        <Txt x={60} y={372} size={16} tone="muted">‖x‖²: same for every y of a query, so it can't change the ranking</Txt>
        <Txt x={60} y={400} size={16} tone="muted">−2XYᵀ: one cuBLAS GEMM (SIFT1M: 1.28 Tflop, under a second)</Txt>
        <Txt x={60} y={428} size={16} tone="muted">‖y‖²: added inside the k-select kernel: 2 passes over D, not 3+</Txt>
      </In>
      <In t={io(p, 0.68, 0.8)} dx={16} dy={0}>
        <Txt x={664} y={276} size={17} weight={650} tone="d">Why k-select is hard</Txt>
        <Txt x={664} y={304} size={15} tone="muted">heap: serial updates, each</Txt>
        <Txt x={664} y={326} size={15} tone="muted">lane takes a different path</Txt>
        <Txt x={664} y={354} size={15} tone="muted">sorting each full row: more</Txt>
        <Txt x={664} y={376} size={15} tone="muted">than 10× slower (paper)</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">The multiply is the easy part. Picking the k smallest per row is the bottleneck.</Txt></In>
    </g>
  )
}

// WarpSelect, simulated for real on illustrative input: 8 lanes (a real warp has 32), k = 8, t = 2.
const WS_L = 8, WS_T = 2, WS_K = 8, WS_N = 20
type WSState = { T: number[][]; W: number[]; inc: number[] | null; acc: boolean[]; merged: boolean; rejected: number; seen: number; merges: number }
const WS: WSState[] = (() => {
  const r = rand(7)
  const T = Array.from({ length: WS_L }, () => Array(WS_T).fill(Infinity) as number[])
  let W = Array(WS_K).fill(Infinity) as number[]
  let rejected = 0, merges = 0
  const out: WSState[] = [{ T: T.map(q => [...q]), W: [...W], inc: null, acc: [], merged: false, rejected: 0, seen: 0, merges: 0 }]
  for (let s = 0; s < WS_N; s++) {
    const inc = Array.from({ length: WS_L }, () => Math.floor(r() * 100))
    const acc = inc.map((a, j) => {
      if (a < T[j][0]) { T[j][0] = a; T[j].sort((u, v) => v - u); return true }
      rejected++
      return false
    })
    const merged = T.some(q => q[0] < W[WS_K - 1])
    if (merged) {
      const all = [...W, ...T.flat()].sort((u, v) => u - v)
      W = all.slice(0, WS_K)
      const rest = all.slice(WS_K)
      for (let j = 0; j < WS_L; j++) T[j] = rest.filter((_, i) => i % WS_L === j).sort((u, v) => v - u)
      merges++
    }
    out.push({ T: T.map(q => [...q]), W: [...W], inc, acc, merged, rejected, seen: (s + 1) * WS_L, merges })
  }
  return out
})()
const fmtV = (v: number) => (v === Infinity ? '∞' : String(v))

function WarpSelect({ p }: Frame) {
  const k = p < 0.14 ? 0 : 1 + stepOf(seg(p, 0.14, 0.84), WS_N)
  const st = WS[k]
  const show = io(p, 0.02, 0.12)
  const rowY = (j: number) => 146 + j * 38
  return (
    <g>
      <SceneHead p={p} kicker="The GPU part · WarpSelect" title="Top-k in registers, one pass, no syncing" />
      <g opacity={show}>
        <Txt x={150} y={122} size={14} anchor="middle" tone="muted" mono>incoming</Txt>
        <Txt x={242} y={122} size={13} tone="muted" mono>thread queue, T₀ = worst</Txt>
        <Txt x={460} y={122} size={14} tone="muted" mono>warp queue: k best so far (shared)</Txt>
        {Array.from({ length: WS_L }, (_, j) => (
          <g key={j}>
            <Txt x={96} y={rowY(j) + 15} size={14} anchor="end" mono tone="muted">lane {j}</Txt>
            {st.inc && <Box x={122} y={rowY(j)} w={56} h={30} label={String(st.inc[j])} tone={st.acc[j] ? 'accent' : 'muted'} fill={st.acc[j] ? 0.25 : 0.04} size={16} mono o={st.acc[j] ? 1 : 0.55} />}
            {st.inc && !st.acc[j] && <line x1={130} y1={rowY(j) + 15} x2={170} y2={rowY(j) + 15} stroke="var(--pv-muted)" strokeWidth={1.5} />}
            <Arrow x1={184} y1={rowY(j) + 15} x2={236} y2={rowY(j) + 15} draw={st.inc && st.acc[j] ? 1 : 0} tone="accent" width={1.5} />
            {st.T[j].map((v, i) => (
              <Box key={i} x={242 + i * 62} y={rowY(j)} w={56} h={30} label={fmtV(v)} tone="b" fill={v === Infinity ? 0.03 : 0.16} size={16} mono />
            ))}
          </g>
        ))}
        {st.W.map((v, i) => (
          <Box key={i} x={460 + i * 54} y={146} w={48} h={40} label={fmtV(v)} tone="accent" fill={v === Infinity ? 0.03 : 0.2} size={17} mono />
        ))}
        <Txt x={460} y={202} size={13} tone="muted" mono>lane-stride across the 32 lanes, sorted</Txt>
      </g>
      {k > 0 && (
        <g>
          <Txt x={460} y={240} size={17}>warp ballot: any lane with T₀ &lt; worst of warp queue?</Txt>
          <Txt x={460} y={270} size={18} weight={650} tone={st.merged ? 'accent' : 'muted'}>
            {st.merged ? 'yes → odd-size merge of all queues' : 'no → keep streaming'}
          </Txt>
          <Txt x={460} y={318} size={16} tone="muted" mono>group {k} of {WS_N} · {st.seen} values read</Txt>
          <Txt x={460} y={344} size={16} tone="muted" mono>dropped on arrival: {st.rejected}</Txt>
          <Txt x={460} y={370} size={16} tone="muted" mono>full merges: {st.merges}</Txt>
        </g>
      )}
      <In t={io(p, 0.8, 0.9)}>
        <Txt x={460} y={420} size={14} tone="muted">Shown: 8 lanes, k = 8, t = 2, random input.</Txt>
        <Txt x={460} y={442} size={14} tone="muted">Real: 32 lanes, k up to 1024, t = 2 to 8.</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Most values are dropped at the first compare. 55% of peak at k = 100 (16% at k = 1000).</Txt></In>
    </g>
  )
}

// Figure 1 of the paper: odd-size merge of sorted arrays of sizes 5 and 3, in 4 parallel steps.
const OM_ROWS = [
  [1, 3, 4, 8, 9, 0, 3, 7],
  [1, 3, 4, 3, 0, 9, 8, 7],
  [0, 3, 4, 3, 1, 7, 8, 9],
  [0, 3, 1, 3, 4, 7, 8, 9],
  [0, 1, 3, 3, 4, 7, 8, 9],
]
const OM_PAIRS: [number, number][][] = [
  [],
  [[4, 5], [3, 6], [2, 7]],
  [[0, 4], [5, 7]],
  [[1, 3], [2, 4], [5, 6]],
  [[1, 2], [3, 4]],
]

function OddMerge({ p }: Frame) {
  const cx = (i: number) => 200 + i * 56 + (i >= 5 ? 28 : 0)
  const ry = (r: number) => 112 + r * 78
  return (
    <g>
      <SceneHead p={p} kicker="The GPU part · merging networks" title="Odd-size merging: any lengths, few steps" />
      {OM_ROWS.map((row, r) => {
        const t = r === 0 ? io(p, 0.03, 0.12) : io(p, 0.12 + r * 0.14, 0.22 + r * 0.14)
        if (t <= 0) return null
        return (
          <g key={r} opacity={t}>
            <Txt x={180} y={ry(r) + 20} size={15} anchor="end" mono tone="muted">{r === 0 ? 'input' : `step ${r}`}</Txt>
            {OM_PAIRS[r].map(([a, b], k) => {
              const yy = ry(r - 1) + 48 + k * 10
              const swapped = OM_ROWS[r - 1][a] > OM_ROWS[r - 1][b]
              const tn = swapped ? 'accent' : 'muted'
              return (
                <g key={k} stroke={`var(--pv-${tn})`} fill={`var(--pv-${tn})`}>
                  <line x1={cx(a) + 24} y1={yy} x2={cx(b) + 24} y2={yy} strokeWidth={2} />
                  <circle cx={cx(a) + 24} cy={yy} r={4} />
                  <circle cx={cx(b) + 24} cy={yy} r={4} />
                </g>
              )
            })}
            {row.map((v, i) => {
              const changed = r > 0 && OM_ROWS[r - 1][i] !== v
              const tn: Tone = r === 0 ? (i < 5 ? 'b' : 'c') : changed ? 'accent' : r === 4 ? 'd' : 'ink'
              return <Box key={i} x={cx(i)} y={ry(r)} w={48} h={40} label={String(v)} tone={tn} fill={changed ? 0.25 : 0.08} size={18} mono />
            })}
          </g>
        )
      })}
      <In t={io(p, 0.05, 0.15)} dx={16} dy={0}>
        <Txt x={700} y={128} size={17} weight={650}>Merge sorted 5 + 3</Txt>
        <Txt x={700} y={156} size={15} tone="muted">numbers from the paper's Fig. 1</Txt>
      </In>
      <In t={io(p, 0.26, 0.36)} dx={16} dy={0}>
        <Txt x={700} y={204} size={15} tone="muted">step 1: left array reversed</Txt>
        <Txt x={700} y={226} size={15} tone="muted">against the right one</Txt>
        <Txt x={700} y={256} size={15} tone="muted">then each half recurses</Txt>
      </In>
      <In t={io(p, 0.5, 0.6)} dx={16} dy={0}>
        <Txt x={700} y={304} size={15} tone="accent">gold = swapped</Txt>
        <Txt x={700} y={330} size={15} tone="muted">grey = compared, kept</Txt>
      </In>
      <In t={io(p, 0.72, 0.84)} dx={16} dy={0}>
        <Txt x={700} y={378} size={15} tone="muted">⌈log₂ 5⌉ + 1 = 4 steps</Txt>
        <Txt x={700} y={404} size={15} tone="muted">each step's swaps run at</Txt>
        <Txt x={700} y={426} size={15} tone="muted">once, via warp shuffles</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Bitonic networks need power-of-2 sizes. Odd sizes let thread queues stay tiny.</Txt></In>
    </g>
  )
}

function MultiGPU({ p }: Frame) {
  const segTones: Tone[] = ['a', 'b', 'c', 'd']
  const rep = io(p, 0.08, 0.4)
  const shard = io(p, 0.42, 0.74)
  const gpu = (x: number, y: number, label: string, parts: number[], t: number, key: string) => (
    <In key={key} t={t}>
      <rect x={x} y={y} width={84} height={96} rx={8} fill="var(--pv-ink)" fillOpacity={0.04} stroke="var(--pv-muted)" />
      <Txt x={x + 42} y={y + 16} size={13} anchor="middle" mono tone="muted">{label}</Txt>
      {parts.map((s, k) => (
        <rect key={k} x={x + 12} y={y + 32 + (k * 52) / parts.length} width={60} height={52 / parts.length - 2} rx={2} fill={`var(--pv-${segTones[s]})`} fillOpacity={0.75} />
      ))}
    </In>
  )
  return (
    <g>
      <SceneHead p={p} kicker="The GPU part · several GPUs" title="Replicate for speed, shard for size" />
      <In t={rep}>
        <Txt x={250} y={122} size={20} anchor="middle" weight={650} tone="b">Replication (R copies)</Txt>
        <Txt x={250} y={150} size={15} anchor="middle" tone="muted">each GPU: whole index, nq/R of the queries</Txt>
      </In>
      {[0, 1, 2, 3].map(g => (
        <g key={'r' + g}>
          <In t={rep}><Box x={68 + g * 94} y={180} w={80} h={34} label={`nq/${4}`} tone={segTones[g]} size={14} mono fill={0.2} /></In>
          <Arrow x1={108 + g * 94} y1={216} x2={108 + g * 94} y2={250} draw={rep} tone={segTones[g]} width={1.5} />
          {gpu(66 + g * 94, 254, `GPU ${g}`, [0, 1, 2, 3], rep, 'rg' + g)}
          <Arrow x1={108 + g * 94} y1={352} x2={250} y2={398} draw={io(p, 0.3, 0.4)} tone="muted" width={1.2} head={false} />
        </g>
      ))}
      <In t={io(p, 0.3, 0.4)}><Box x={150} y={400} w={200} h={40} label="concatenate results" tone="b" size={15} /></In>

      <In t={shard}>
        <Txt x={710} y={122} size={20} anchor="middle" weight={650} tone="c">Sharding (S pieces)</Txt>
        <Txt x={710} y={150} size={15} anchor="middle" tone="muted">each GPU: ℓ/S of the vectors, all queries</Txt>
        <Box x={560} y={180} w={300} h={34} label="all nq queries" tone="accent" size={14} mono fill={0.2} />
      </In>
      {[0, 1, 2, 3].map(g => (
        <g key={'s' + g}>
          <Arrow x1={710} y1={216} x2={568 + g * 94} y2={250} draw={shard} tone="accent" width={1.5} />
          {gpu(526 + g * 94, 254, `GPU ${g}`, [g], shard, 'sg' + g)}
          <Arrow x1={568 + g * 94} y1={352} x2={710} y2={398} draw={io(p, 0.64, 0.74)} tone="muted" width={1.2} head={false} />
        </g>
      ))}
      <In t={io(p, 0.64, 0.74)}><Box x={590} y={400} w={240} h={40} label="k-select again over S lists" tone="c" size={15} /></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={500} size={18} anchor="middle" tone="muted">Combine them: S × R GPUs. Deep1B ran as S = 2, R = 2. YFCC100M as S = 1, R = 4.</Txt></In>
    </g>
  )
}

function Results({ p }: Frame) {
  const t = io(p, 0.08, 0.36)
  const bw = (us: number) => (us / 150) * 330 * t
  const cards = [
    { big: '35 min', a: 'k-NN graph (k = 10) of 95M images,', b: 'YFCC100M, accuracy above 0.8', tone: 'b' as Tone },
    { big: '< 12 h', a: 'graph over 1 billion vectors (Deep1B);', b: 'a lower-quality one in 6 hours', tone: 'c' as Tone },
    { big: '108.7 h', a: 'earlier record: 36.5M vectors on', b: '128 CPU servers (NN-Descent)', tone: 'muted' as Tone },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Results" title="8.5× faster search, billion-scale graphs in hours" />
      <In t={io(p, 0.02, 0.1)}>
        <Txt x={60} y={124} size={17} tone="muted">SIFT1B, 1 GPU, 8-byte codes: time per query</Txt>
      </In>
      <In t={io(p, 0.04, 0.12)}>
        <Txt x={60} y={170} size={16}>prior GPU state of the art</Txt>
        <rect x={60} y={186} width={bw(150)} height={28} rx={4} fill="var(--pv-muted)" fillOpacity={0.7} />
        <Txt x={70 + bw(150)} y={200} size={16} mono>150 µs</Txt>
        <Txt x={60} y={232} size={14} tone="muted" mono>R@10 = 0.35</Txt>
        <Txt x={60} y={272} size={16} tone="accent">this paper</Txt>
        <rect x={60} y={288} width={bw(17.7)} height={28} rx={4} fill="var(--pv-accent)" fillOpacity={0.9} />
        <Txt x={70 + bw(17.7)} y={302} size={16} mono>17.7 µs</Txt>
        <Txt x={60} y={334} size={14} tone="muted" mono>R@10 = 0.376</Txt>
      </In>
      <In t={io(p, 0.34, 0.44)}>
        <Txt x={250} y={400} size={56} anchor="middle" weight={650} tone="accent" mono>8.5×</Txt>
        <Txt x={250} y={444} size={15} anchor="middle" tone="muted">faster and slightly more accurate</Txt>
      </In>
      {cards.map((c, i) => (
        <In key={c.big} t={stagger(p, i, 3, 0.45, 0.82, 0.5)} dx={20} dy={0}>
          <Box x={500} y={112 + i * 118} w={420} h={104} tone={c.tone} fill={0.08} />
          <Txt x={522} y={146 + i * 118} size={30} weight={650} mono tone={c.tone === 'muted' ? 'ink' : c.tone}>{c.big}</Txt>
          <Txt x={522} y={178 + i * 118} size={15} tone="muted">{c.a}</Txt>
          <Txt x={522} y={198 + i * 118} size={15} tone="muted">{c.b}</Txt>
        </In>
      ))}
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Graphs built on 4 Maxwell Titan X GPUs in one machine.</Txt></In>
    </g>
  )
}

function Takeaways({ p }: Frame) {
  const cards = [
    ['Recall is a dial', 'nlist, nprobe, code size: each trades recall for speed or memory.'],
    ['Memory picks the index', '1B × 128 floats is 512 GB. 8-byte PQ codes plus 8-byte ids is 16 GB.'],
    ['Shortlist, then re-rank', 'Compressed codes rank roughly. Re-score the top few hundred with exact vectors.'],
    ['Same ideas everywhere', 'Faiss, Milvus, pgvector: IVF and PQ from this paper, plus graph indexes like HNSW.'],
  ]
  return (
    <g>
      <SceneHead p={p} kicker="What it means for you" title="Four things to remember" />
      {cards.map(([h, b], i) => (
        <In key={h} t={stagger(p, i, 4, 0.05, 0.6, 0.4)}>
          <Box x={60 + (i % 2) * 430} y={120 + Math.floor(i / 2) * 170} w={410} h={150} tone={(['accent', 'b', 'c', 'd'] as const)[i]} fill={0.08} />
          <Txt x={84 + (i % 2) * 430} y={160 + Math.floor(i / 2) * 170} size={22} weight={650} tone={(['accent', 'b', 'c', 'd'] as const)[i]}>{h}</Txt>
          <foreignObject x={84 + (i % 2) * 430} y={180 + Math.floor(i / 2) * 170} width={370} height={84}>
            <p className="pv-fo">{b}</p>
          </foreignObject>
        </In>
      ))}
      <In t={io(p, 0.75, 0.9)}><Txt x={480} y={500} size={18} anchor="middle" tone="muted">Next in the series: Sparse Mixture of Experts.</Txt></In>
    </g>
  )
}

// ---------- module ----------

const scenes: Scene[] = [
  { title: 'Title', View: Intro, ms: 6500, say: 'Billion-scale Similarity Search with GPUs, from Facebook AI Research in 2017. It showed how to find nearest neighbours among a billion vectors on a few GPUs, and it shipped as the Faiss library.' },
  { title: 'Why nearest neighbours', View: WhyNN, say: 'Models turn images, text and products into embeddings, vectors of fifty to over a thousand numbers, where similar things land close together. Search, recommendations and retrieval for RAG all become one question: which stored vectors are nearest to this query?' },
  { title: 'Brute force', View: BruteForce, say: 'The exact answer compares the query with every vector. On the paper\'s one-million-vector test, ten thousand queries cost 1.28 trillion operations. At a billion vectors that is a thousand times more, and the raw floats need about 512 gigabytes, while one GPU had 4 to 32.' },
  { title: 'Inverted file', View: IVF, say: 'The first fix is the inverted file. K-means splits the space into cells, and each vector is filed under its nearest centroid. A query ranks the centroids and scans only the n-probe closest lists. With one probe, neighbours just across a border are missed. Probing three cells finds them.' },
  { title: 'The nprobe dial', View: NprobeDial, say: 'So n-probe is a dial. In my small NumPy run, one probe scans half a percent of the data and finds 71 percent of the true top ten. Sixty-four probes scan a third of it and find 98 percent. Those numbers are from my toy data, not the paper.' },
  { title: 'Product quantization', View: PQ, say: 'The second fix, for memory, is product quantization. Cut a 128-dimension vector into 8 slices. Each slice is replaced by the id of its nearest centroid in its own codebook of 256, which fits in one byte. 512 bytes become 8.' },
  { title: 'Lookup-table distances', View: ADC, say: 'Search never decompresses the codes. The query stays exact. For each slice it computes the distance to all 256 centroids once, giving eight small tables. The distance to any stored vector is then eight lookups and a sum.' },
  { title: 'IVFADC', View: IVFADC, say: 'The paper\'s main index, IVFADC, combines both. The coarse quantizer picks the cell, and product quantization encodes the residual: the vector minus its centroid. A search picks n-probe cells, builds lookup tables, scans the codes and keeps the best k.' },
  { title: 'Distances as a matrix multiply', View: GEMM, say: 'On the GPU, exact distances are a matrix multiply. Expand the squared distance, and the cross term for every query and vector pair is one cuBLAS call. The multiply is fast. What held earlier GPU code back was picking the k smallest values from each row.' },
  { title: 'WarpSelect', View: WarpSelect, say: 'WarpSelect keeps the selection in registers. Each of the 32 lanes in a warp holds a tiny sorted queue, and the warp shares a queue of the k best so far. A value worse than its lane\'s worst is dropped at once, the common case. Only when a lane fills with winners does the warp merge everything.' },
  { title: 'Odd-size merging', View: OddMerge, say: 'The merges are sorting networks: fixed patterns of compare and swap that run in parallel across lanes. Classic bitonic networks need power-of-two sizes. The paper\'s odd-size network merges any lengths, here 5 and 3 in four parallel steps.' },
  { title: 'Several GPUs', View: MultiGPU, say: 'A billion vectors outgrow one GPU. Replication copies the index to every GPU and splits the queries. Sharding splits the index, sends every query to every shard, and runs one more k-selection on the partial results. Deep1B used two shards times two replicas.' },
  { title: 'Results', View: Results, say: 'On a billion SIFT vectors with 8-byte codes, one GPU reached recall at ten of 0.376 in 17.7 microseconds per query. The previous GPU method needed 150 microseconds for 0.35, so 8.5 times faster. A ten-neighbour graph of 95 million images took 35 minutes, and a billion-vector graph under 12 hours.' },
  { title: 'Takeaways', View: Takeaways, say: 'Four things to keep. Approximate search is a dial between recall, speed and memory. Memory decides which index you can use. Shortlist with compressed codes, then re-rank exactly. And these same ideas sit inside every vector database you will use.' },
]

export const deck = { title: 'Billion-scale Similarity Search with GPUs', subtitle: 'Faiss, scene by scene', scenes }

export const figures: PaperModule['figures'] = {
  'why-nn': { caption: 'Embeddings put similar items near each other, so search, recommendations and RAG all become k-nearest-neighbour search.', ms: 7000, h: 540, View: WhyNN },
  'brute-force-cost': { caption: 'At a billion vectors the raw floats alone are about 512 GB, far beyond one GPU. 8-byte PQ codes fit.', ms: 7000, h: 540, View: BruteForce },
  'ivf-cells': { caption: 'k-means cells (an inverted file). The query scans only the nprobe nearest cells; dashed rings are true neighbours it misses.', ms: 9000, h: 540, View: IVF },
  'nprobe-recall': { caption: 'Recall@10 and share of data scanned as nprobe grows (my toy NumPy run, code below).', ms: 7000, h: 540, View: NprobeDial },
  'product-quantization': { caption: 'Product quantization: 8 slices, each replaced by a 1-byte centroid id. 512 bytes become 8 (ids illustrative).', ms: 8000, h: 540, View: PQ },
  'adc-tables': { caption: 'Asymmetric distance: 8 tables of 256 distances per query, then 8 lookups per stored vector (values illustrative).', ms: 8000, h: 540, View: ADC },
  'ivfadc': { caption: 'IVFADC: the coarse centroid picks the list, PQ encodes the residual y − q1(y).', ms: 8000, h: 540, View: IVFADC },
  'gemm-distances': { caption: 'Exact distances for a whole batch are one GEMM; the k smallest of each row then need a fast k-select.', ms: 8000, h: 540, View: GEMM },
  'warpselect': { caption: 'WarpSelect, simulated on random input with 8 lanes, k = 8, t = 2: most values are dropped at the first compare.', ms: 10000, h: 540, View: WarpSelect },
  'odd-merge': { caption: "The paper's Figure 1: an odd-size network merges sorted arrays of 5 and 3 in 4 parallel steps.", ms: 8000, h: 540, View: OddMerge },
  'multi-gpu': { caption: 'Replication splits the queries, sharding splits the index. Sharded results need one more k-selection.', ms: 8000, h: 540, View: MultiGPU },
}
