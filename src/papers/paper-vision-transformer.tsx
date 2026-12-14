// Animated explainer for "An Image is Worth 16x16 Words" (Dosovitskiy et al., ICLR 2021), the
// Vision Transformer. Built on src/components/paper/kit.tsx; see docs/paper-explainers.md.
// Every number shown comes from the paper (arXiv 2010.11929). Pictures, attention dots and
// similarity tiles are illustrative and say so on screen.
import type { ReactNode } from 'react'
import {
  Arrow, Box, In, Path, SceneHead, TitleCard, Txt,
  clamp, col, io, lerp, seg, stagger, stepOf,
  type Frame, type PaperModule, type Scene, type Tone,
} from '../components/paper/kit'

// ---------- a synthetic picture, drawn only with theme tones ----------
// img(u, v) maps a point of the unit square to a tone and a fill strength: sky, a sun,
// far hills and a meadow. Sampling it on any grid gives the "pixels" of a scene.

function img(u: number, v: number): [Tone, number] {
  const sun = Math.hypot(u - 0.72, v - 0.25)
  if (sun < 0.11) return ['accent', 0.95 - sun * 3]
  const near = 0.66 + 0.07 * Math.sin(u * 7 + 0.4)
  if (v > near) return ['c', 0.4 + 0.5 * (v - near) + 0.08 * Math.sin(u * 47) * Math.sin(v * 53)]
  const far = 0.55 + 0.06 * Math.sin(u * 4 + 1.2)
  if (v > far) return ['a', 0.38 + 0.25 * (v - far)]
  return ['b', 0.12 + 0.4 * (1 - v)]
}

/** n x n samples of img over the square [u0, u0+span] x [v0, v0+span], drawn size x size. */
function Picture({ x, y, size, n, u0 = 0, v0 = 0, span = 1, o = 1, frame = false }: {
  x: number; y: number; size: number; n: number; u0?: number; v0?: number; span?: number; o?: number; frame?: boolean
}) {
  const c = size / n
  const cells: ReactNode[] = []
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const [t, val] = img(u0 + ((j + 0.5) / n) * span, v0 + ((i + 0.5) / n) * span)
    cells.push(<rect key={i * n + j} x={x + j * c} y={y + i * c} width={c + 0.4} height={c + 0.4} fill={col(t)} fillOpacity={clamp(val)} />)
  }
  return (
    <g opacity={o}>
      {cells}
      {frame && <rect x={x} y={y} width={size} height={size} fill="none" stroke={col('rule')} strokeWidth={1} />}
    </g>
  )
}

/** Patch k of the 14 x 14 grid (raster order), as a small picture. */
const Patch = ({ k, x, y, size, n = 2, o = 1 }: { k: number; x: number; y: number; size: number; n?: number; o?: number }) => (
  <Picture x={x} y={y} size={size} n={n} u0={(k % 14) / 14} v0={Math.floor(k / 14) / 14} span={1 / 14} o={o} frame />
)

// deterministic pseudo-random in [0, 1)
const rnd = (a: number, b: number) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s) }

// ---------- scenes ----------

function Intro({ p }: Frame) {
  return (
    <g>
      {Array.from({ length: 14 }, (_, k) => (
        <In key={k} t={stagger(p, k, 14, 0.15, 0.7, 0.4)} dy={-10}>
          <Patch k={14 * 9 + k} x={480 - 7 * 52 + k * 52 + 4} y={420} size={44} n={4} o={0.8} />
        </In>
      ))}
      <TitleCard p={p} kicker="Dosovitskiy et al. · Google Research · ICLR 2021" title="An Image is Worth 16×16 Words"
        lines={['Cut a picture into patches and treat each one like a word.', 'A plain Transformer, no convolutions, for image recognition.']} />
    </g>
  )
}

function Bias({ p }: Frame) {
  // CNN side: a 3x3 kernel slides over an 8x8 grid
  const gx = 70, gy = 140, c = 34
  const spots = [[0, 0], [0, 2], [0, 5], [3, 1], [3, 4], [5, 3]]
  const k = stepOf(seg(p, 0.08, 0.5), spots.length)
  const [kr, kc] = spots[k]
  // Transformer side: 16 patches on a ring, all pairs connected
  const cx = 715, cy = 280, R = 125
  const node = (i: number): [number, number] => [cx + R * Math.cos((i / 16) * 2 * Math.PI - Math.PI / 2), cy + R * Math.sin((i / 16) * 2 * Math.PI - Math.PI / 2)]
  const lines = io(p, 0.55, 0.75)
  return (
    <g>
      <SceneHead p={p} kicker="The problem" title="CNNs come with assumptions built in" />
      <In t={io(p, 0.02, 0.1)}>
        <Txt x={gx} y={115} size={18} tone="b" weight={600}>CNN (e.g. ResNet)</Txt>
        <Picture x={gx} y={gy} size={8 * c} n={8} o={0.75} />
        {Array.from({ length: 9 }, (_, i) => (
          <g key={i}>
            <line x1={gx + i * c} y1={gy} x2={gx + i * c} y2={gy + 8 * c} stroke={col('rule')} />
            <line x1={gx} y1={gy + i * c} x2={gx + 8 * c} y2={gy + i * c} stroke={col('rule')} />
          </g>
        ))}
      </In>
      {p > 0.08 && <rect x={gx + kc * c} y={gy + kr * c} width={3 * c} height={3 * c} rx={4} fill={col('accent')} fillOpacity={0.18} stroke={col('accent')} strokeWidth={3} />}
      <In t={io(p, 0.12, 0.25)}>
        <Txt x={gx} y={440} size={16}>Locality: each unit sees a 3 × 3 neighbourhood.</Txt>
        <Txt x={gx} y={466} size={16} tone="muted">Same filter everywhere: shift in, shift out.</Txt>
      </In>
      <In t={io(p, 0.5, 0.6)}><Txt x={540} y={115} size={18} tone="accent" weight={600}>Plain Transformer (ViT)</Txt></In>
      {lines > 0 && Array.from({ length: 16 }, (_, i) => Array.from({ length: 16 }, (__, j) => i < j && (
        <line key={`${i}-${j}`} x1={node(i)[0]} y1={node(i)[1]} x2={lerp(node(i)[0], node(j)[0], lines)} y2={lerp(node(i)[1], node(j)[1], lines)}
          stroke={col('accent')} strokeWidth={0.8} opacity={0.35} />
      )))}
      {Array.from({ length: 16 }, (_, i) => (
        <In key={i} t={stagger(p, i, 16, 0.5, 0.62, 0.5)}>
          <Patch k={i * 12 + 3} x={node(i)[0] - 14} y={node(i)[1] - 14} size={28} />
        </In>
      ))}
      <In t={io(p, 0.7, 0.82)}>
        <Txt x={540} y={440} size={16}>Global: every patch sees every patch, layer 1.</Txt>
        <Txt x={540} y={466} size={16} tone="muted">No 2D built in: positions must be learned.</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">CNNs bake in locality and translation equivariance. ViT has to learn them from data.</Txt></In>
    </g>
  )
}

function Patchify({ p }: Frame) {
  const px = 60, py = 130, S = 308, ps = S / 14
  const cut = io(p, 0.1, 0.3)
  const sx = 425, sy = 170, sq = 15, sg = 2
  const fade = io(p, 0.4, 0.5)
  return (
    <g>
      <SceneHead p={p} kicker="The idea" title="Cut the image into 16 × 16 patches" />
      <In t={io(p, 0, 0.08)}><Txt x={px} y={112} size={15} tone="muted" mono>224 × 224 px (illustrative)</Txt></In>
      <Picture x={px} y={py} size={S} n={28} o={lerp(1, 0.22, fade)} />
      {Array.from({ length: 13 }, (_, i) => (
        <g key={i}>
          <Path d={`M${px + (i + 1) * ps},${py} L${px + (i + 1) * ps},${py + S}`} draw={cut} tone="ink" width={1.2} o={0.7} />
          <Path d={`M${px},${py + (i + 1) * ps} L${px + S},${py + (i + 1) * ps}`} draw={cut} tone="ink" width={1.2} o={0.7} />
        </g>
      ))}
      <In t={io(p, 0.05, 0.15)} dx={16} dy={0}>
        <Txt x={sx} y={120} size={17} tone="muted">One token per pixel: 50,176 tokens. Far too many.</Txt>
      </In>
      <In t={io(p, 0.22, 0.34)} dx={16} dy={0}>
        <Txt x={sx} y={150} size={17}>224 / 16 = 14 per side  →  14 × 14 = <tspan fill={col('accent')} fontWeight={650}>196 patches</tspan></Txt>
      </In>
      {Array.from({ length: 196 }, (_, k) => {
        const t = io(p, 0.42 + (k / 196) * 0.3, 0.5 + (k / 196) * 0.3)
        if (t <= 0) return null
        const r = Math.floor(k / 14), c = k % 14
        const x = lerp(px + c * ps, sx + (k % 28) * (sq + sg), t)
        const y = lerp(py + r * ps, sy + 20 + Math.floor(k / 28) * (sq + sg), t)
        return <Patch key={k} k={k} x={x} y={y} size={lerp(ps, sq, t)} />
      })}
      <In t={io(p, 0.76, 0.86)}>
        <Txt x={sx} y={sy + 20 + 7 * (sq + sg) + 18} size={15} tone="muted" mono>1 → 196, read in raster order (row by row)</Txt>
        <Txt x={sx} y={sy + 20 + 7 * (sq + sg) + 62} size={17}>A sequence, like the words of a sentence.</Txt>
        <Txt x={sx} y={sy + 20 + 7 * (sq + sg) + 90} size={17} tone="muted">Attention over 196 tokens is cheap enough.</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">N = H·W / P². The patch cut is one of only two places ViT is told an image is 2D.</Txt></In>
    </g>
  )
}

function Project({ p }: Frame) {
  const K = 2 * 14 + 9 // patch 38: the edge of the sun
  const zx = 60, zy = 150, zs = 176
  const strip = io(p, 0.25, 0.45)
  const seg64 = 64, sh = 300 / seg64
  const vec = io(p, 0.6, 0.72)
  return (
    <g>
      <SceneHead p={p} kicker="The idea" title="Flatten each patch, project it to a vector" />
      <In t={io(p, 0.02, 0.12)}>
        <Txt x={zx} y={130} size={15} tone="muted" mono>one patch: 16 × 16 px × 3 colours</Txt>
        <Patch k={K} x={zx} y={zy} size={zs} n={16} />
        <Picture x={zx} y={360} size={112} n={28} o={0.8} />
        <rect x={zx + 9 * 8} y={360 + 2 * 8} width={8} height={8} fill="none" stroke={col('accent')} strokeWidth={2} />
        <Txt x={zx + 126} y={395} size={14} tone="muted">patch 38</Txt>
        <Txt x={zx + 126} y={417} size={14} tone="muted">of 196</Txt>
      </In>
      <Arrow x1={zx + zs + 8} y1={zy + zs / 2} x2={290} y2={zy + zs / 2} draw={io(p, 0.18, 0.26)} />
      {Array.from({ length: seg64 }, (_, i) => {
        const pi = Math.floor((i / seg64) * 256), r = Math.floor(pi / 16), c = pi % 16
        const [t, v] = img((K % 14) / 14 + ((c + 0.5) / 16) / 14, Math.floor(K / 14) / 14 + ((r + 0.5) / 16) / 14)
        return <rect key={i} x={300} y={130 + i * sh} width={22} height={sh + 0.3} fill={col(t)} fillOpacity={clamp(v)} opacity={clamp(strip * seg64 - i)} />
      })}
      <In t={io(p, 0.4, 0.5)}>
        <Txt x={311} y={448} size={14} anchor="middle" mono tone="muted">16·16·3</Txt>
        <Txt x={311} y={470} size={16} anchor="middle" mono weight={600}>= 768</Txt>
      </In>
      <Arrow x1={330} y1={280} x2={385} y2={280} draw={io(p, 0.45, 0.52)} />
      <In t={io(p, 0.48, 0.58)}><Box x={390} y={235} w={120} h={90} label="× E" sub="768 × D" tone="accent" size={24} mono fill={0.15} /></In>
      <In t={io(p, 0.5, 0.6)}><Txt x={450} y={345} size={14} anchor="middle" tone="muted">trainable</Txt></In>
      <Arrow x1={515} y1={280} x2={565} y2={280} draw={io(p, 0.55, 0.62)} />
      {Array.from({ length: 12 }, (_, i) => (
        <rect key={i} x={575} y={148 + i * 22} width={30} height={20} rx={3} fill={col('b')} fillOpacity={(0.15 + rnd(i, 3) * 0.75) * vec} />
      ))}
      <In t={vec}><Txt x={590} y={428} size={14} anchor="middle" tone="muted">D numbers</Txt></In>
      <In t={io(p, 0.68, 0.8)} dx={16} dy={0}>
        <Txt x={650} y={180} size={18} weight={600} tone="b">The patch embedding</Txt>
        <Txt x={650} y={215} size={16}>ViT-Base: D = 768</Txt>
        <Txt x={650} y={245} size={16}>Same E for all 196 patches</Txt>
        <Txt x={650} y={300} size={16} tone="muted">In code this is a 16 × 16</Txt>
        <Txt x={650} y={326} size={16} tone="muted">convolution with stride 16:</Txt>
        <Txt x={650} y={352} size={16} tone="muted">one kernel step per patch.</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Each patch becomes one token. These are the “16 × 16 words” of the title.</Txt></In>
    </g>
  )
}

function Sequence({ p }: Frame) {
  const items: (number | 'cls' | 'dots')[] = ['cls', 0, 1, 2, 3, 4, 5, 6, 7, 8, 'dots', 195]
  const w = 58, gap = 10, x0 = 480 - (items.length * (w + gap) - gap) / 2
  const X = (i: number) => x0 + i * (w + gap)
  const rowB = io(p, 0.1, 0.3), cls = io(p, 0.3, 0.42), pos = io(p, 0.45, 0.62), sum = io(p, 0.66, 0.78)
  return (
    <g>
      <SceneHead p={p} kicker="The idea" title="Add a [class] token and position embeddings" />
      {items.map((it, i) => (
        <g key={i}>
          {typeof it === 'number' && <In t={io(p, 0.02, 0.1)}><Patch k={it} x={X(i) + 7} y={105} size={44} n={4} /></In>}
          {it === 'dots' && <In t={io(p, 0.02, 0.1)}><Txt x={X(i) + w / 2} y={127} size={22} anchor="middle" tone="muted">…</Txt></In>}
          {typeof it === 'number' && <Arrow x1={X(i) + w / 2} y1={153} x2={X(i) + w / 2} y2={190} draw={rowB} width={1.5} />}
          {it === 'dots'
            ? <In t={rowB}><Txt x={X(i) + w / 2} y={215} size={22} anchor="middle" tone="muted">…</Txt></In>
            : it === 'cls'
              ? <In t={cls} dy={-20}><Box x={X(i)} y={195} w={w} h={40} label="cls" tone="accent" size={16} mono fill={0.25} /></In>
              : <In t={rowB}><Box x={X(i)} y={195} w={w} h={40} label={`p${it + 1}`} tone="b" size={16} mono fill={0.15} /></In>}
          {it === 'dots'
            ? <In t={pos}><Txt x={X(i) + w / 2} y={305} size={22} anchor="middle" tone="muted">…</Txt></In>
            : <In t={pos}><Box x={X(i)} y={285} w={w} h={40} label={String(it === 'cls' ? 0 : (it as number) + 1)} tone="c" size={16} mono fill={0.15} /></In>}
          {it === 'dots'
            ? <In t={sum}><Txt x={X(i) + w / 2} y={395} size={22} anchor="middle" tone="muted">…</Txt></In>
            : <In t={sum}><Box x={X(i)} y={375} w={w} h={40} tone={it === 'cls' ? 'accent' : 'ink'} fill={0.22} /></In>}
        </g>
      ))}
      <In t={rowB}><rect x={400} y={162} width={160} height={20} rx={4} fill="var(--pv-stage)" /><Txt x={480} y={172} size={14} anchor="middle" tone="muted">× E (one shared matrix)</Txt></In>
      <In t={cls}><Txt x={X(0) + w / 2} y={172} size={14} anchor="middle" tone="accent">learned</Txt></In>
      <In t={pos}><Txt x={480} y={260} size={16} anchor="middle" tone="c">+ learned position embeddings E_pos, one per slot (0 … 196)</Txt></In>
      <In t={sum}><Txt x={480} y={350} size={18} anchor="middle" tone="muted">=</Txt></In>
      <In t={io(p, 0.74, 0.84)}>
        <Txt x={480} y={442} size={17} anchor="middle">197 vectors of size D enter the encoder (ViT-Base: 197 × 768)</Txt>
        <Txt x={480} y={474} size={16} anchor="middle" mono tone="muted">z₀ = [x_class; x_p1·E; … ; x_pN·E] + E_pos</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">The [class] token’s final state is the image representation, as with BERT’s [CLS].</Txt></In>
    </g>
  )
}

// Illustrative similarity of 1D-learned position embeddings on a 7 x 7 patch grid (cf. the paper's Figure 7).
const posSim = (r: number, c: number, i: number, j: number) => {
  const d2 = (r - i) ** 2 + (c - j) ** 2
  return clamp(0.62 * Math.exp(-d2 / 2.2) + (r === i ? 0.22 : 0) + (c === j ? 0.22 : 0) - 0.05)
}

function PosSim({ p }: Frame) {
  const gx = 130, gy = 118, cell = 5, gap = 0, tile = 7 * (cell + gap) - gap, step = tile + 10
  const hr = 2, hc = 4
  return (
    <g>
      <SceneHead p={p} kicker="What it learns" title="Position embeddings rediscover the 2D grid" />
      {Array.from({ length: 49 }, (_, k) => {
        const r = Math.floor(k / 7), c = k % 7
        return (
          <In key={k} t={stagger(p, k, 49, 0.05, 0.5, 0.3)} dy={6}>
            <rect x={gx + c * step - 1} y={gy + r * step - 1} width={tile + 2} height={tile + 2} fill="none" stroke={col('rule')} />
            {Array.from({ length: 49 }, (_, q) => {
              const i = Math.floor(q / 7), j = q % 7
              return <rect key={q} x={gx + c * step + j * (cell + gap)} y={gy + r * step + i * (cell + gap)} width={cell} height={cell} fill={col('accent')} fillOpacity={0.04 + 0.96 * posSim(r, c, i, j)} />
            })}
          </In>
        )
      })}
      {Array.from({ length: 7 }, (_, i) => (
        <g key={i} opacity={io(p, 0.05, 0.15)}>
          <Txt x={gx - 12} y={gy + i * step + tile / 2} size={13} anchor="end" mono tone="muted">{i + 1}</Txt>
          <Txt x={gx + i * step + tile / 2} y={gy + 7 * step + 4} size={13} anchor="middle" mono tone="muted">{i + 1}</Txt>
        </g>
      ))}
      <In t={io(p, 0.05, 0.15)}>
        <Txt x={gx + 3.5 * step - 5} y={gy + 7 * step + 28} size={14} anchor="middle" tone="muted">patch column</Txt>
        <g transform={`translate(${gx - 42} ${gy + 3.5 * step}) rotate(-90)`}><Txt x={0} y={0} size={14} anchor="middle" tone="muted">patch row</Txt></g>
      </In>
      <rect x={gx + hc * step - 4} y={gy + hr * step - 4} width={tile + 8} height={tile + 8} rx={4} fill="none" stroke={col('accent')} strokeWidth={2.5} opacity={io(p, 0.52, 0.6)} />
      <In t={io(p, 0.52, 0.64)} dx={16} dy={0}>
        <Txt x={560} y={130} size={17}>Each tile: one patch’s position</Txt>
        <Txt x={560} y={156} size={17}>embedding compared (cosine) with</Txt>
        <Txt x={560} y={182} size={17}>all 49. Bright = similar.</Txt>
        <Txt x={560} y={225} size={16} tone="accent">Close patches look alike, and so</Txt>
        <Txt x={560} y={249} size={16} tone="accent">do patches in the same row or column.</Txt>
      </In>
      <In t={io(p, 0.68, 0.8)} dx={16} dy={0}>
        <Txt x={560} y={300} size={15} tone="muted" mono>ImageNet 5-shot, ViT-B/16 (Table 8)</Txt>
        <Txt x={560} y={330} size={16}>no position embedding</Txt><Txt x={900} y={330} size={16} anchor="end" mono>0.614</Txt>
        <Txt x={560} y={358} size={16}>learned 1-D (default)</Txt><Txt x={900} y={358} size={16} anchor="end" mono tone="accent">0.642</Txt>
        <Txt x={560} y={386} size={16}>learned 2-D (x and y)</Txt><Txt x={900} y={386} size={16} anchor="end" mono>0.640</Txt>
        <Txt x={560} y={414} size={16}>relative</Txt><Txt x={900} y={414} size={16} anchor="end" mono>0.640</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={16} anchor="middle" tone="muted">Illustrative recreation of the paper’s Figure 7 (ViT-L/32: 224 / 32 = 7 × 7 patches). Nothing 2D was hard-coded.</Txt></In>
    </g>
  )
}

function Encoder({ p }: Frame) {
  const bx = 100, bw = 250, cx = bx + bw / 2
  const tS = (i: number) => io(p, 0.04 + i * 0.06, 0.12 + i * 0.06)
  const plus = (y: number, t: number) => (
    <g opacity={t}>
      <circle cx={cx} cy={y} r={13} fill="none" stroke={col('ink')} strokeWidth={1.6} />
      <Txt x={cx} y={y + 1} size={20} anchor="middle">+</Txt>
    </g>
  )
  const head = io(p, 0.6, 0.72)
  const cls = [['bird', 0.72], ['ball', 0.18], ['car', 0.1]] as const
  return (
    <g>
      <SceneHead p={p} kicker="The model" title="A standard Transformer encoder, norm first" />
      <rect x={bx - 45} y={128} width={bw + 80} height={302} rx={12} fill="none" stroke={col('rule')} strokeDasharray="6 5" opacity={tS(0)} />
      <In t={tS(0)}><Txt x={bx + bw + 52} y={280} size={18} mono tone="muted">L×</Txt></In>
      <In t={tS(0)}><Txt x={cx} y={470} size={16} anchor="middle" tone="muted">embedded patches z₀ (197 tokens)</Txt></In>
      <Arrow x1={cx} y1={455} x2={cx} y2={402} draw={tS(1)} width={1.6} />
      <In t={tS(1)}><Box x={bx} y={362} w={bw} h={38} label="Norm" tone="muted" size={16} /></In>
      <Arrow x1={cx} y1={362} x2={cx} y2={342} draw={tS(2)} width={1.6} />
      <In t={tS(2)}><Box x={bx} y={302} w={bw} h={38} label="Multi-head attention" tone="b" size={16} fill={0.15} /></In>
      <Arrow x1={cx} y1={302} x2={cx} y2={290} draw={tS(2)} width={1.6} head={false} />
      {plus(276, tS(3))}
      <Path d={`M${cx},440 L${bx - 25},440 L${bx - 25},276 L${cx - 13},276`} draw={tS(3)} tone="muted" width={1.6} />
      <Arrow x1={cx} y1={263} x2={cx} y2={243} draw={tS(4)} width={1.6} />
      <In t={tS(4)}><Box x={bx} y={205} w={bw} h={38} label="Norm" tone="muted" size={16} /></In>
      <Arrow x1={cx} y1={205} x2={cx} y2={185} draw={tS(5)} width={1.6} />
      <In t={tS(5)}><Box x={bx} y={145} w={bw} h={38} label="MLP (2 layers, GELU)" tone="c" size={16} fill={0.15} /></In>
      <Path d={`M${cx},258 L${bx - 25},258 L${bx - 25},115 L${cx - 13},115`} draw={tS(6)} tone="muted" width={1.6} />
      <Arrow x1={cx} y1={145} x2={cx} y2={128} draw={tS(6)} width={1.6} head={false} />
      {plus(115, tS(6))}
      <In t={io(p, 0.42, 0.55)} dx={16} dy={0}>
        <Txt x={480} y={128} size={17} mono>z′ₗ = MSA(LN(zₗ₋₁)) + zₗ₋₁</Txt>
        <Txt x={480} y={158} size={17} mono>zₗ  = MLP(LN(z′ₗ)) + z′ₗ</Txt>
        <Txt x={480} y={188} size={17} mono>y   = LN(z_L⁰)</Txt>
        <Txt x={480} y={222} size={15} tone="muted">LayerNorm before each block, residual after.</Txt>
        <Txt x={480} y={244} size={15} tone="muted">(The 2017 Transformer normalised after the residual.)</Txt>
      </In>
      <Path d={`M${cx + 13},115 L420,115 L420,315 L475,315`} draw={head} tone="accent" width={2} />
      <In t={head}>
        <Box x={480} y={292} w={130} h={46} label="[class] out" tone="accent" size={15} mono fill={0.2} />
        <Arrow x1={612} y1={315} x2={642} y2={315} tone="accent" />
        <Box x={646} y={292} w={110} h={46} label="MLP head" tone="accent" size={15} fill={0.12} />
        <Arrow x1={758} y1={315} x2={786} y2={315} tone="accent" />
      </In>
      {cls.map(([name, v], i) => (
        <In key={name} t={io(p, 0.68 + i * 0.03, 0.76 + i * 0.03)} dx={-10} dy={0}>
          <Txt x={792} y={285 + i * 30} size={15} mono>{name}</Txt>
          <rect x={840} y={276 + i * 30} width={v * 90} height={18} rx={3} fill={col('accent')} fillOpacity={0.8} />
        </In>
      ))}
      <In t={io(p, 0.74, 0.86)}>
        <Txt x={480} y={385} size={15} tone="muted">Pre-training head: MLP with one hidden layer.</Txt>
        <Txt x={480} y={409} size={15} tone="muted">Fine-tuning: one zero-initialised D × K linear layer.</Txt>
        <Txt x={480} y={433} size={15} tone="muted">(Class scores here are made up.)</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">No convolutions anywhere. Patches in, one class token out.</Txt></In>
    </g>
  )
}

// Table 5: ImageNet top-1 (%) after fine-tuning at 384, by pre-training dataset.
const T5 = [
  { set: 'ImageNet', size: '1.3M images', vals: [77.91, 76.53, null] },
  { set: 'ImageNet-21k', size: '14M images', vals: [83.97, 85.15, 85.13] },
  { set: 'JFT-300M', size: '303M images', vals: [84.15, 87.12, 88.04] },
] as const
const T5_MODELS = [['ViT-B/16', 'b'], ['ViT-L/16', 'accent'], ['ViT-H/14', 'd']] as const

function DataScale({ p }: Frame) {
  const x0 = 110, base = 430, lo = 70, pxPer = 14 // axis 70..90 %
  const yOf = (v: number) => base - (v - lo) * pxPer
  const bw = 46
  return (
    <g>
      <SceneHead p={p} kicker="The key result" title="Bigger models only pay off with more data" />
      <In t={io(p, 0.02, 0.1)}>
        {[70, 75, 80, 85, 90].map(v => (
          <g key={v}>
            <line x1={x0 - 10} y1={yOf(v)} x2={680} y2={yOf(v)} stroke={col('rule')} strokeDasharray={v === 70 ? undefined : '3 5'} />
            <Txt x={x0 - 16} y={yOf(v)} size={13} anchor="end" mono tone="muted">{v}</Txt>
          </g>
        ))}
        <Txt x={x0 - 10} y={130} size={14} tone="muted">ImageNet top-1 %, after fine-tuning</Txt>
      </In>
      {T5.map((g, gi) => {
        const gx = x0 + 20 + gi * 190
        const t = io(p, 0.12 + gi * 0.2, 0.28 + gi * 0.2)
        return (
          <g key={g.set}>
            <In t={io(p, 0.1 + gi * 0.2, 0.2 + gi * 0.2)}>
              <Txt x={gx + 75} y={452} size={16} anchor="middle" weight={600}>{g.set}</Txt>
              <Txt x={gx + 75} y={474} size={14} anchor="middle" tone="muted">{g.size}</Txt>
            </In>
            {g.vals.map((v, mi) => v === null ? null : (
              <g key={mi}>
                <rect x={gx + mi * (bw + 6)} y={lerp(base, yOf(v), t)} width={bw} height={(base - yOf(v)) * t} rx={3} fill={col(T5_MODELS[mi][1])} fillOpacity={0.85} />
                <In t={seg(t, 0.8, 1)}><Txt x={gx + mi * (bw + 6) + bw / 2} y={yOf(v) - 12} size={13} anchor="middle" mono>{v.toFixed(2)}</Txt></In>
              </g>
            ))}
          </g>
        )
      })}
      <In t={io(p, 0.05, 0.15)}>
        {T5_MODELS.map(([m, tone], i) => (
          <g key={m}>
            <rect x={715} y={140 + i * 28} width={16} height={16} rx={3} fill={col(tone)} fillOpacity={0.85} />
            <Txt x={740} y={148 + i * 28} size={15} mono>{m}</Txt>
          </g>
        ))}
      </In>
      <In t={io(p, 0.3, 0.4)}><Txt x={715} y={258} size={16}>1.3M: Large loses to Base</Txt></In>
      <In t={io(p, 0.5, 0.6)}><Txt x={715} y={288} size={16}>14M: about equal</Txt></In>
      <In t={io(p, 0.7, 0.8)}><Txt x={715} y={318} size={16} tone="accent">303M: the biggest wins</Txt></In>
      <In t={io(p, 0.8, 0.9)}>
        <Txt x={715} y={370} size={14} tone="muted">Paper’s Table 5 (fine-tuned at</Txt>
        <Txt x={715} y={392} size={14} tone="muted">384 px). ViT-H/14 was not</Txt>
        <Txt x={715} y={414} size={14} tone="muted">trained on ImageNet alone.</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">With few built-in assumptions, the model has to learn them, and that takes data.</Txt></In>
    </g>
  )
}

function Crossover({ p }: Frame) {
  const xs = [110, 258, 392, 540] // 9M, 30M, 90M, 300M on a log axis
  const res = [300, 262, 242, 234], vit = [400, 292, 226, 168]
  const curve = (ys: number[]) => `M${xs[0]},${ys[0]} C${xs[0] + 60},${ys[0] - (ys[0] - ys[1]) * 0.9} ${xs[1] - 50},${ys[1] + 10} ${xs[1]},${ys[1]} S${xs[2] - 50},${ys[2] + 6} ${xs[2]},${ys[2]} S${xs[3] - 50},${ys[3] + 4} ${xs[3]},${ys[3]}`
  return (
    <g>
      <SceneHead p={p} kicker="The key result" title="Against ResNets: lose small, win big" />
      <In t={io(p, 0.02, 0.1)}>
        <line x1={90} y1={430} x2={570} y2={430} stroke={col('rule')} strokeWidth={1.5} />
        <line x1={90} y1={130} x2={90} y2={430} stroke={col('rule')} strokeWidth={1.5} />
        {['9M', '30M', '90M', '300M'].map((l, i) => <Txt key={l} x={xs[i]} y={450} size={14} anchor="middle" mono tone="muted">{l}</Txt>)}
        <Txt x={330} y={476} size={14} anchor="middle" tone="muted">JFT pre-training images (log scale)</Txt>
        <g transform="translate(70 280) rotate(-90)"><Txt x={0} y={0} size={14} anchor="middle" tone="muted">ImageNet few-shot accuracy</Txt></g>
      </In>
      <Path d={curve(res)} draw={io(p, 0.1, 0.4)} tone="b" width={3} />
      <In t={io(p, 0.3, 0.4)}><Txt x={548} y={252} size={15} tone="b" mono>ResNet50</Txt></In>
      <Path d={curve(vit)} draw={io(p, 0.4, 0.7)} tone="accent" width={3} />
      <In t={io(p, 0.62, 0.72)}><Txt x={548} y={160} size={15} tone="accent" mono>ViT-B/32</Txt></In>
      <In t={io(p, 0.55, 0.65)}><Txt x={128} y={404} size={14} tone="accent">much worse at 9M</Txt></In>
      <In t={io(p, 0.66, 0.76)}><Txt x={400} y={205} size={14} tone="accent" anchor="end">better from 90M</Txt></In>
      <In t={io(p, 0.4, 0.55)} dx={16} dy={0}>
        <Txt x={648} y={140} size={16} tone="muted">Similar cost: ViT-B/32 is slightly</Txt>
        <Txt x={648} y={164} size={16} tone="muted">faster than ResNet50.</Txt>
        <Txt x={648} y={214} size={17} tone="b">CNN: assumptions built in.</Txt>
        <Txt x={648} y={240} size={16} tone="muted">Learns fast from little data,</Txt>
        <Txt x={648} y={264} size={16} tone="muted">plateaus sooner.</Txt>
        <Txt x={648} y={314} size={17} tone="accent">ViT: learns them from data.</Txt>
        <Txt x={648} y={340} size={16} tone="muted">Overfits small sets, keeps</Txt>
        <Txt x={648} y={364} size={16} tone="muted">improving on big ones.</Txt>
      </In>
      <In t={io(p, 0.78, 0.88)}><Txt x={648} y={420} size={17} italic>“Large scale training trumps</Txt><Txt x={648} y={446} size={17} italic>inductive bias.”</Txt></In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={16} anchor="middle" tone="muted">Schematic: the shape of the paper’s Figure 4 (linear 5-shot ImageNet), not its plotted values.</Txt></In>
    </g>
  )
}

// Table 2 of the paper.
const T2 = [
  { name: 'BiT-L (ResNet152x4)', acc: 87.54, accTxt: '87.54', core: 9.9, tone: 'muted' as Tone },
  { name: 'Noisy Student (EffNet-L2)', acc: 88.5, accTxt: '88.4/88.5', core: 12.3, tone: 'muted' as Tone },
  { name: 'ViT-L/16 · ImageNet-21k', acc: 85.3, accTxt: '85.30', core: 0.23, tone: 'c' as Tone },
  { name: 'ViT-L/16 · JFT-300M', acc: 87.76, accTxt: '87.76', core: 0.68, tone: 'b' as Tone },
  { name: 'ViT-H/14 · JFT-300M', acc: 88.55, accTxt: '88.55', core: 2.5, tone: 'accent' as Tone },
]

function Results({ p }: Frame) {
  const y0 = 150, rh = 52, ax = 265, apx = 25, cx0 = 600, cpx = 22
  const ta = io(p, 0.1, 0.4), tc = io(p, 0.45, 0.7)
  return (
    <g>
      <SceneHead p={p} kicker="Results" title="State of the art, with far less pre-training compute" />
      <In t={io(p, 0.02, 0.1)}>
        <Txt x={ax} y={y0 - 22} size={14} tone="muted">ImageNet top-1 % (axis starts at 80)</Txt>
        <Txt x={cx0} y={y0 - 22} size={14} tone="muted">Pre-training, TPUv3-core-days</Txt>
      </In>
      {T2.map((r, i) => {
        const y = y0 + i * rh
        const la = (r.acc - 80) * apx * ta, lc = r.core * cpx * tc
        return (
          <g key={r.name}>
            <In t={io(p, 0.03 + i * 0.02, 0.12 + i * 0.02)}><Txt x={ax - 14} y={y + 16} size={15} anchor="end" tone={r.tone === 'muted' ? 'muted' : 'ink'}>{r.name}</Txt></In>
            <rect x={ax} y={y + 4} width={Math.max(0, la)} height={24} rx={4} fill={col(r.tone)} fillOpacity={0.85} />
            {ta > 0.95 && <Txt x={ax + la + 8} y={y + 16} size={15} mono>{r.accTxt}</Txt>}
            <rect x={cx0} y={y + 4} width={Math.max(0, lc)} height={24} rx={4} fill={col(r.tone)} fillOpacity={0.85} />
            {tc > 0.95 && <Txt x={cx0 + lc + 8} y={y + 16} size={15} mono>{`${r.core}k`}</Txt>}
          </g>
        )
      })}
      <line x1={cx0 - 20} y1={y0 - 8} x2={cx0 - 20} y2={y0 + 5 * rh - 10} stroke={col('rule')} />
      <In t={io(p, 0.74, 0.84)}>
        <Txt x={480} y={430} size={16} anchor="middle">ViT-H/14 also: ImageNet-ReaL 90.72 · CIFAR-100 94.55 · VTAB (19 tasks) 77.63</Txt>
        <Txt x={480} y={458} size={15} anchor="middle" tone="muted">ViT-L/16 on ImageNet-21k: about 30 days on one 8-core cloud TPUv3.</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={510} size={17} anchor="middle" tone="muted">ViT-L/16 matches or beats BiT-L on the same JFT data with 0.68k instead of 9.9k TPUv3-core-days.</Txt></In>
    </g>
  )
}

function AttnDistance({ p }: Frame) {
  const x0 = 100, x1 = 540, top = 140, base = 430
  const xOf = (l: number) => x0 + ((l - 0.5) / 24) * (x1 - x0)
  const yOf = (d: number) => base - (d / 120) * (base - top)
  const show = seg(p, 0.12, 0.6)
  // query patch and two attention spreads on the picture
  const qx = 640 + 0.36 * 200, qy = 130 + 0.4 * 200
  return (
    <g>
      <SceneHead p={p} kicker="What it learns" title="Attention reaches further with depth" />
      <In t={io(p, 0.02, 0.1)}>
        <line x1={x0 - 10} y1={base} x2={x1 + 10} y2={base} stroke={col('rule')} strokeWidth={1.5} />
        <line x1={x0 - 10} y1={top - 10} x2={x0 - 10} y2={base} stroke={col('rule')} strokeWidth={1.5} />
        {[0, 40, 80, 120].map(v => <Txt key={v} x={x0 - 18} y={yOf(v)} size={13} anchor="end" mono tone="muted">{v}</Txt>)}
        {[1, 6, 12, 18, 24].map(l => <Txt key={l} x={xOf(l)} y={450} size={13} anchor="middle" mono tone="muted">{l}</Txt>)}
        <Txt x={(x0 + x1) / 2} y={474} size={14} anchor="middle" tone="muted">layer (ViT-L/16 has 24, each with 16 heads)</Txt>
        <g transform={`translate(${x0 - 56} ${(top + base) / 2}) rotate(-90)`}><Txt x={0} y={0} size={14} anchor="middle" tone="muted">mean attention distance (px)</Txt></g>
      </In>
      {Array.from({ length: 24 }, (_, l) => Array.from({ length: 16 }, (__, h) => {
        const vis = clamp(show * 24 - l)
        if (vis <= 0) return null
        const lo = lerp(8, 92, Math.min(1, l / 12))
        const d = lo + rnd(l + 1, h + 1) * (116 - lo)
        return <circle key={`${l}-${h}`} cx={xOf(l + 1) + (h - 7.5) * 0.6} cy={yOf(d)} r={3.6} fill={col(d < 45 ? 'b' : 'accent')} fillOpacity={0.75 * vis} />
      }))}
      <In t={io(p, 0.55, 0.68)} dx={16} dy={0}>
        <Picture x={640} y={130} size={200} n={20} o={0.55} />
        <circle cx={qx} cy={qy} r={22} fill={col('b')} fillOpacity={0.3} stroke={col('b')} strokeWidth={2} />
        <circle cx={qx} cy={qy} r={88} fill="none" stroke={col('accent')} strokeWidth={2} strokeDasharray="6 5" />
        <rect x={qx - 5} y={qy - 5} width={10} height={10} fill={col('ink')} />
        <Txt x={640} y={355} size={15} tone="b">local head: a few patches away,</Txt>
        <Txt x={640} y={377} size={15} tone="b">like an early convolution</Txt>
        <Txt x={640} y={407} size={15} tone="accent">global head: most of the image,</Txt>
        <Txt x={640} y={429} size={15} tone="accent">already in layer 1</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={16} anchor="middle" tone="muted">Illustrative dots following the paper’s Figure 7 (right). Distance is like a CNN’s receptive field.</Txt></In>
    </g>
  )
}

// a smooth 2D "position embedding" colouring: row drives one tone, column another
function PosGrid({ x, y, n, cell, show = 1 }: { x: number; y: number; n: number; cell: number; show?: number }) {
  const out: ReactNode[] = []
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const vis = clamp(show * n - i)
    if (vis <= 0) continue
    const u = j / (n - 1), v = i / (n - 1)
    out.push(
      <g key={i * n + j} opacity={vis}>
        <rect x={x + j * cell} y={y + i * cell} width={cell - 1} height={cell - 1} fill={col('b')} fillOpacity={0.1 + 0.6 * v} />
        <rect x={x + j * cell} y={y + i * cell} width={cell - 1} height={cell - 1} fill={col('accent')} fillOpacity={0.05 + 0.55 * u * (1 - 0.4 * v)} />
      </g>,
    )
  }
  return <g>{out}</g>
}

function HiRes({ p }: Frame) {
  const c = 13
  return (
    <g>
      <SceneHead p={p} kicker="Fine-tuning" title="Fine-tune at higher resolution, resize the positions" />
      <In t={io(p, 0.03, 0.15)}>
        <Txt x={80} y={128} size={16} mono tone="muted">pre-train: 224 px</Txt>
        <PosGrid x={80} y={150} n={14} cell={c} />
        <Txt x={80} y={355} size={16}>14 × 14 = 196 patches</Txt>
      </In>
      <Arrow x1={290} y1={245} x2={505} y2={245} draw={io(p, 0.25, 0.4)} tone="accent" width={2.5} />
      <In t={io(p, 0.3, 0.42)}>
        <Txt x={398} y={222} size={15} anchor="middle" tone="accent">2D-interpolate E_pos</Txt>
        <Txt x={398} y={270} size={14} anchor="middle" tone="muted">same 16 px patches</Txt>
      </In>
      <In t={io(p, 0.38, 0.45)}><Txt x={520} y={128} size={16} mono tone="muted">fine-tune: 384 px</Txt></In>
      <PosGrid x={520} y={150} n={24} cell={c} show={io(p, 0.4, 0.68)} />
      <In t={io(p, 0.62, 0.72)}><Txt x={520} y={484} size={16}>24 × 24 = 576 patches</Txt></In>
      <In t={io(p, 0.68, 0.8)} dx={-12} dy={0}>
        <Txt x={80} y={398} size={15} tone="muted">Longer sequence, same weights.</Txt>
        <Txt x={80} y={422} size={15} tone="muted">Only the position table is resized,</Txt>
        <Txt x={80} y={446} size={15} tone="muted">by each patch’s place in the image.</Txt>
        <Txt x={80} y={476} size={15} tone="muted">Table 2: 512 px (L/16), 518 px (H/14).</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={16} anchor="middle" tone="muted">The patch cut and this resize are the only places ViT is told the image is 2D. (Colours are illustrative.)</Txt></In>
    </g>
  )
}

const T1 = [
  ['ViT-Base', '12', '768', '3072', '12', '86M'],
  ['ViT-Large', '24', '1024', '4096', '16', '307M'],
  ['ViT-Huge', '32', '1280', '5120', '16', '632M'],
]
// Table 6: JFT-300M, 7 epochs. Pre-training exaFLOPs and ImageNet top-1 after fine-tuning.
const T6 = [
  { m: 'ViT-B/32', tokens: 49, ef: 55, acc: '80.73', tone: 'b' as Tone },
  { m: 'ViT-B/16', tokens: 196, ef: 224, acc: '84.15', tone: 'b' as Tone },
  { m: 'ViT-L/32', tokens: 49, ef: 196, acc: '84.37', tone: 'accent' as Tone },
  { m: 'ViT-L/16', tokens: 196, ef: 783, acc: '86.30', tone: 'accent' as Tone },
]

function Cost({ p }: Frame) {
  const cols = [60, 230, 310, 395, 470, 545]
  const bx = 300, bpx = 0.38
  const tb = io(p, 0.5, 0.75)
  return (
    <g>
      <SceneHead p={p} kicker="The price" title="ViT-L/16: model size, then patch size" />
      <In t={io(p, 0.03, 0.14)}>
        {['Model', 'Layers', 'D', 'MLP', 'Heads', 'Params'].map((h, i) => (
          <Txt key={h} x={cols[i]} y={120} size={14} tone="muted" anchor={i === 0 ? 'start' : 'end'}>{h}</Txt>
        ))}
        <line x1={60} y1={134} x2={545} y2={134} stroke={col('rule')} />
        {T1.map((r, ri) => r.map((v, i) => (
          <Txt key={ri + '-' + i} x={cols[i]} y={156 + ri * 30} size={16} mono={i > 0} anchor={i === 0 ? 'start' : 'end'} tone={ri === 1 ? 'accent' : 'ink'}>{v}</Txt>
        )))}
      </In>
      <In t={io(p, 0.18, 0.3)} dx={16} dy={0}>
        <Txt x={610} y={130} size={30} mono weight={650}>ViT-<tspan fill={col('accent')}>L</tspan>/<tspan fill={col('b')}>16</tspan></Txt>
        <Txt x={610} y={168} size={15} tone="accent">L = Large (24 layers, 307M)</Txt>
        <Txt x={610} y={192} size={15} tone="b">16 = 16 × 16 pixel patches</Txt>
        <Txt x={610} y={228} size={15} tone="muted">tokens at 224 px:</Txt>
        <Txt x={630} y={252} size={15} mono tone="muted">/32 → 49</Txt>
        <Txt x={630} y={274} size={15} mono tone="muted">/16 → 196</Txt>
        <Txt x={630} y={296} size={15} mono tone="muted">/14 → 256</Txt>
      </In>
      <In t={io(p, 0.42, 0.52)}><Txt x={60} y={312} size={14} tone="muted">JFT-300M, 7 epochs (Table 6): pre-training exaFLOPs · ImageNet top-1</Txt></In>
      {T6.map((r, i) => {
        const y = 330 + i * 36
        const len = r.ef * bpx * tb
        return (
          <g key={r.m}>
            <In t={io(p, 0.45, 0.55)}>
              <Txt x={60} y={y + 13} size={15} mono tone={r.tone}>{r.m}</Txt>
              <Txt x={bx - 14} y={y + 13} size={14} anchor="end" mono tone="muted">{r.tokens} tok</Txt>
            </In>
            <rect x={bx} y={y + 2} width={Math.max(0, len)} height={22} rx={4} fill={col(r.tone)} fillOpacity={0.8} />
            {tb > 0.95 && <Txt x={bx + len + 10} y={y + 13} size={15} mono>{r.ef} · {r.acc}%</Txt>}
          </g>
        )
      })}
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={17} anchor="middle" tone="muted">Tokens grow as 1/P²: halve the patch, 4× the tokens, about 4× the compute.</Txt></In>
    </g>
  )
}

function Takeaways({ p }: Frame) {
  const cards = [
    ['Images are token sequences', 'Patches plus one linear layer, then the same encoder as text.'],
    ['Data beats built-in bias, at scale', 'ResNets win on 1.3M images. From 14M up, ViT matches the best CNNs.'],
    ['Patch size is a cost knob', 'Smaller patches: more tokens, quadratic attention, better accuracy.'],
    ['Little data? Start pre-trained', 'Fine-tune a pre-trained ViT with a new head, at higher resolution.'],
  ]
  return (
    <g>
      <SceneHead p={p} kicker="What it means for you" title="Four things to remember" />
      {cards.map(([h, b], i) => (
        <In key={h} t={stagger(p, i, 4, 0.05, 0.6, 0.4)}>
          <Box x={60 + (i % 2) * 430} y={120 + Math.floor(i / 2) * 170} w={410} h={150} tone={(['accent', 'b', 'c', 'd'] as const)[i]} fill={0.08} />
          <Txt x={84 + (i % 2) * 430} y={160 + Math.floor(i / 2) * 170} size={21} weight={650} tone={(['accent', 'b', 'c', 'd'] as const)[i]}>{h}</Txt>
          <foreignObject x={84 + (i % 2) * 430} y={180 + Math.floor(i / 2) * 170} width={370} height={80}>
            <p className="pv-fo">{b}</p>
          </foreignObject>
        </In>
      ))}
      <In t={io(p, 0.75, 0.9)}><Txt x={480} y={500} size={18} anchor="middle" tone="muted">Next in the series: CLIP, which trains a ViT on images paired with text.</Txt></In>
    </g>
  )
}

// ---------- module ----------

const scenes: Scene[] = [
  { title: 'Title', View: Intro, say: 'An Image is Worth 16 by 16 Words, from Google Research, ICLR 2021. It showed that a plain Transformer, built for text, can classify images as well as the best convolutional networks, given enough data.' },
  { title: 'Built-in assumptions', View: Bias, say: 'Convolutional networks come with assumptions built in. Each unit looks at a small neighbourhood, and the same filter slides over the whole image, so a shifted object gives a shifted response. A Transformer has none of this. Every token can attend to every other token from the first layer, and it knows nothing about two dimensions.' },
  { title: 'Patches', View: Patchify, say: 'Attending over single pixels would be far too expensive: a 224 by 224 image has over fifty thousand of them. So ViT cuts the image into 16 by 16 pixel patches. That gives 14 patches per side, 196 in total, read row by row like the words of a sentence.' },
  { title: 'Patch embedding', View: Project, say: 'Each patch is flattened into one long vector: 16 times 16 pixels times 3 colours is 768 numbers. One trainable matrix projects it to the model width D. The same matrix is used for every patch, so in code this step is a strided convolution.' },
  { title: 'Class token and positions', View: Sequence, say: 'Like BERT, ViT puts an extra learnable class token at the front. Then it adds a learned position embedding to every slot, so the model can tell where each patch came from. The encoder sees 197 vectors: one class token and 196 patches.' },
  { title: 'Learned positions', View: PosSim, say: 'The position embeddings are a plain one-dimensional lookup table, with nothing two-dimensional built in. After training, nearby patches have similar embeddings, and so do patches in the same row or column. The model learned the grid by itself, and hand-made 2D embeddings scored no better.' },
  { title: 'The encoder', View: Encoder, say: 'The encoder is the standard Transformer encoder, with layer norm moved before each block. Each layer is multi-head self-attention, then a two-layer MLP with a GELU, each wrapped in a residual connection. The class token’s final state goes through a small head to predict the label.' },
  { title: 'Data scale', View: DataScale, say: 'Now the key experiment. Pre-trained on ImageNet’s 1.3 million images, ViT-Large is worse than ViT-Base. On ImageNet-21k, with 14 million, they are about equal. Only with JFT’s 300 million images does the bigger model pull clearly ahead.' },
  { title: 'The crossover', View: Crossover, say: 'Against ResNets the story is the same. On a 9 million image subset, ViT-B/32 does much worse than a ResNet50 of similar cost. From 90 million images on, ViT wins. In the paper’s words, large scale training trumps inductive bias.' },
  { title: 'Results', View: Results, say: 'The headline results. ViT-H/14 reaches 88.55 percent on ImageNet, level with the best CNNs. ViT-L/16 matches or beats the BiT ResNet on the same JFT data, using about 680 TPU core days instead of 9,900.' },
  { title: 'Attention distance', View: AttnDistance, say: 'What does the trained model do? The paper measures how far, in pixels, each head looks. In the first layers some heads stay local, much like convolution filters, while others already span most of the image. Deeper in the network, almost every head looks wide.' },
  { title: 'Higher resolution', View: HiRes, say: 'Fine-tuning works best at a higher resolution than pre-training. ViT keeps the 16 pixel patch, so a 384 pixel image gives a 24 by 24 grid, 576 tokens. The learned position embeddings are resized with 2D interpolation to match.' },
  { title: 'Patch size and cost', View: Cost, say: 'Model names combine size and patch size: ViT-L/16 is the Large model with 16 pixel patches. The token count falls with the square of the patch size. Going from 32 to 16 pixel patches gives four times the tokens and about four times the pre-training compute, for a few points of accuracy.' },
  { title: 'Takeaways', View: Takeaways, say: 'Four things to keep. An image can be a sequence of tokens, so one architecture now handles text and vision. Data can replace built-in assumptions, but only at scale. Patch size is a cost knob. And with little data, start from pre-trained weights.' },
]

export const deck = { title: 'An Image is Worth 16×16 Words', subtitle: 'The Vision Transformer, scene by scene', scenes }

export const figures: PaperModule['figures'] = {
  'cnn-vs-transformer': { caption: 'A CNN sees a small neighbourhood with shared filters. A Transformer connects every patch to every other from layer 1.', ms: 8000, h: 540, View: Bias },
  'patchify': { caption: 'A 224 × 224 image cut into 16 × 16 patches: 14 per side, 196 tokens in raster order (illustrative picture).', ms: 8000, h: 540, View: Patchify },
  'patch-embedding': { caption: 'Each patch is flattened to 768 numbers and multiplied by one shared, trainable matrix E.', ms: 7000, h: 540, View: Project },
  'class-and-positions': { caption: 'A learnable [class] token goes in front, and a learned position embedding is added to every slot: 197 tokens.', ms: 7500, h: 540, View: Sequence },
  'position-similarity': { caption: 'Learned 1D position embeddings end up encoding the 2D grid (illustrative recreation of Figure 7, ViT-L/32).', ms: 7500, h: 540, View: PosSim },
  'encoder': { caption: 'Pre-norm Transformer encoder: LayerNorm, attention, residual; LayerNorm, GELU MLP, residual. Repeated L times.', ms: 8000, h: 540, View: Encoder },
  'data-scale': { caption: 'ImageNet top-1 by pre-training dataset (the paper’s Table 5). Larger ViTs only win with more data.', ms: 8000, h: 540, View: DataScale },
  'crossover': { caption: 'Schematic of the paper’s Figure 4: ResNets win on small pre-training sets, ViT overtakes from 90M images.', ms: 7500, h: 540, View: Crossover },
  'attention-distance': { caption: 'Mean attention distance per head and layer (illustrative dots following Figure 7): local and global heads early, global later.', ms: 7500, h: 540, View: AttnDistance },
  'higher-resolution': { caption: 'Fine-tuning at 384 px keeps 16 px patches, so the grid grows to 24 × 24 and position embeddings are 2D-interpolated.', ms: 7000, h: 540, View: HiRes },
  'patch-size-cost': { caption: 'Halving the patch size gives 4× the tokens and about 4× the pre-training compute (the paper’s Tables 1 and 6).', ms: 7500, h: 540, View: Cost },
}
