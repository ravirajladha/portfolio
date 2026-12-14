// Animated explainer for "Learning Transferable Visual Models From Natural Language Supervision"
// (Radford et al., OpenAI, ICML 2021), better known as CLIP. Part 5 of the paper series.
// Helpers come from src/components/paper/kit.tsx; see docs/paper-explainers.md for the rules.
// Every number on screen is from the paper (arXiv 2103.00020). Made-up example values are labelled.
import {
  Arrow, Box, Grid, In, Path, SceneHead, TitleCard, Token, Txt,
  col, io, lerp, seg, softmax, stagger,
  type Frame, type PaperModule, type Scene, type Tone,
} from '../components/paper/kit'

// ---------- local helpers ----------

/** A small "photo" placeholder: frame, sun and hills in one tone, with an optional caption under it. */
function Pic({ x, y, w = 120, h = 90, tone = 'b', label, o = 1 }: { x: number; y: number; w?: number; h?: number; tone?: Tone; label?: string; o?: number }) {
  const hills = `M${x + 6},${y + h - 6} L${x + w * 0.34},${y + h * 0.44} L${x + w * 0.54},${y + h * 0.7} L${x + w * 0.7},${y + h * 0.52} L${x + w - 6},${y + h - 6} Z`
  return (
    <g opacity={o}>
      <rect x={x} y={y} width={w} height={h} rx={8} fill={col(tone)} fillOpacity={0.12} stroke={col(tone)} strokeWidth={1.6} />
      <circle cx={x + w * 0.74} cy={y + h * 0.3} r={Math.min(w, h) * 0.1} fill={col(tone)} fillOpacity={0.7} />
      <path d={hills} fill={col(tone)} fillOpacity={0.45} />
      {label && <Txt x={x + w / 2} y={y + h + 16} size={14} anchor="middle" tone="muted">{label}</Txt>}
    </g>
  )
}

/** A horizontal embedding vector: a strip of cells with pseudo-random shading. */
function Vec({ x, y, n = 8, tone = 'b', seed = 1, cell = 16, o = 1 }: { x: number; y: number; n?: number; tone?: Tone; seed?: number; cell?: number; o?: number }) {
  return (
    <g opacity={o}>
      {Array.from({ length: n }, (_, i) => {
        const v = (Math.sin(seed * 12.9 + i * 7.3) + 1) / 2
        return <rect key={i} x={x + i * (cell + 2)} y={y} width={cell} height={cell} rx={3} fill={col(tone)} fillOpacity={0.15 + v * 0.75} />
      })}
    </g>
  )
}

/** A card with a heading and a wrapped paragraph (same pattern as the reference takeaways). */
function Card({ x, y, w, h, tone, head, body }: { x: number; y: number; w: number; h: number; tone: Tone; head: string; body: string }) {
  return (
    <g>
      <Box x={x} y={y} w={w} h={h} tone={tone} fill={0.08} />
      <Txt x={x + 24} y={y + 38} size={21} weight={650} tone={tone}>{head}</Txt>
      <foreignObject x={x + 24} y={y + 58} width={w - 44} height={h - 64}>
        <p className="pv-fo">{body}</p>
      </foreignObject>
    </g>
  )
}

const TONES: Tone[] = ['a', 'b', 'c', 'd', 'accent']

// ---------- scenes ----------

function Intro({ p }: Frame) {
  // faint image tiles on the left, caption lines on the right, joined by arcs
  return (
    <g>
      {[0, 1, 2, 3].map(i => {
        const x = 70 + i * 220
        return (
          <g key={i}>
            <In t={io(p, 0.1 + i * 0.06, 0.35 + i * 0.06)}><Pic x={x} y={410} w={70} h={50} tone={TONES[i]} o={0.5} /></In>
            <Path d={`M${x + 70},435 Q${x + 110},395 ${x + 150},435`} draw={io(p, 0.3 + i * 0.06, 0.55 + i * 0.06)} tone="accent" width={1.5} o={0.5} />
            <In t={io(p, 0.35 + i * 0.06, 0.6 + i * 0.06)}><rect x={x + 152} y={428} width={40} height={14} rx={4} fill={col(TONES[i])} fillOpacity={0.4} /></In>
          </g>
        )
      })}
      <TitleCard p={p} kicker="Radford et al. · OpenAI · ICML 2021" title="CLIP"
        lines={['Learning Transferable Visual Models From Natural Language Supervision', 'Images and their captions, trained into one shared space.']} />
    </g>
  )
}

const CLASSES = ['0   tench', '1   goldfish', '2   great white shark', '⋮', '999 toilet tissue']

function FixedLabels({ p }: Frame) {
  const flow = io(p, 0.12, 0.3)
  const fresh = io(p, 0.5, 0.62)
  const miss = io(p, 0.6, 0.72)
  return (
    <g>
      <SceneHead p={p} kicker="The problem" title="Vision models only know a fixed list of names" />
      <In t={io(p, 0.02, 0.12)}><Pic x={70} y={165} w={150} h={110} tone="b" label="photo" /></In>
      <Arrow x1={225} y1={220} x2={285} y2={220} draw={flow} />
      <In t={flow}><Box x={290} y={185} w={160} h={70} label="image model" sub="e.g. ResNet-50" tone="b" size={18} /></In>
      <Arrow x1={455} y1={220} x2={505} y2={220} draw={io(p, 0.25, 0.35)} />
      <In t={io(p, 0.28, 0.4)}><Txt x={512} y={114} size={14} tone="muted" mono>1000 fixed outputs</Txt></In>
      {CLASSES.map((c, i) => (
        <In key={c} t={stagger(p, i, CLASSES.length, 0.28, 0.48, 0.4)}>
          {c === '⋮'
            ? <Txt x={640} y={142 + i * 44} size={20} anchor="middle" tone="muted">⋮</Txt>
            : <Box x={512} y={124 + i * 44} w={260} h={36} label={c} tone="muted" size={15} mono fill={0.06} />}
        </In>
      ))}
      <In t={fresh} dx={-16} dy={0}>
        <Token x={70} y={372} text="new: “a red sneaker”" tone="d" size={16} />
      </In>
      <Arrow x1={320} y1={392} x2={500} y2={392} draw={miss} tone="d" dashed />
      <In t={miss}>
        <Txt x={512} y={392} size={18} tone="d" weight={600}>✗ no output for it</Txt>
      </In>
      <In t={io(p, 0.7, 0.82)}>
        <Txt x={70} y={446} size={17} tone="muted">Fix: collect and hand-label a new dataset, then retrain the head.</Txt>
        <Txt x={70} y={472} size={17} tone="muted">ImageNet alone took 1.28 million labelled images for its 1000 classes.</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Supervision is a list someone wrote down before training. Anything else needs new labels.</Txt></In>
    </g>
  )
}

const CAPTIONS = [
  'my dog at the beach', 'homemade pizza, day 3', 'old red bicycle for sale', 'sunset from the ferry',
  'Boeing 747 on approach', 'street food in Bangkok', 'kitten asleep on a laptop', 'diagram of a human heart',
]

function WebPairs({ p }: Frame) {
  const count = io(p, 0.55, 0.8)
  return (
    <g>
      <SceneHead p={p} kicker="The data" title="400 million images that came with their own text" />
      {CAPTIONS.map((c, i) => {
        const x = 60 + (i % 4) * 215, y = 108 + Math.floor(i / 4) * 160
        return (
          <In key={c} t={stagger(p, i, CAPTIONS.length, 0.04, 0.5, 0.35)}>
            <rect x={x} y={y} width={200} height={146} rx={10} fill="none" stroke={col('rule')} strokeWidth={1.2} />
            <Pic x={x + 10} y={y + 10} w={180} h={92} tone={TONES[i % 5]} />
            <Txt x={x + 100} y={y + 124} size={14} anchor="middle" tone="ink" italic>{c}</Txt>
          </In>
        )
      })}
      <In t={io(p, 0.5, 0.6)}>
        <Txt x={60} y={460} size={44} tone="accent" weight={650} mono>{Math.round(400 * count)}M</Txt>
        <Txt x={196} y={462} size={19} tone="ink">(image, text) pairs</Txt>
      </In>
      <In t={io(p, 0.65, 0.78)} dx={16} dy={0}>
        <Txt x={520} y={448} size={16} tone="muted">found with 500,000 search queries,</Txt>
        <Txt x={520} y={472} size={16} tone="muted">up to 20,000 pairs per query · called WIT</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">No labelling team: the caption is the label. (Captions above are illustrative.)</Txt></In>
    </g>
  )
}

function TwoEncoders({ p }: Frame) {
  const a = io(p, 0.05, 0.2), b = io(p, 0.18, 0.32), c = io(p, 0.3, 0.42)
  const ta = io(p, 0.38, 0.5), tb = io(p, 0.46, 0.58), tc = io(p, 0.54, 0.66)
  const meet = io(p, 0.66, 0.8)
  const cx = 830, cy = 270
  return (
    <g>
      <SceneHead p={p} kicker="The model" title="Two encoders, one shared space" />
      {/* image row */}
      <In t={a}><Pic x={50} y={125} w={120} h={90} tone="b" label="image" /></In>
      <Arrow x1={175} y1={170} x2={225} y2={170} draw={b} tone="b" />
      <In t={b}><Box x={230} y={130} w={200} h={80} label="Image encoder" sub="ResNet or ViT" tone="b" size={19} /></In>
      <Arrow x1={432} y1={170} x2={470} y2={170} draw={c} tone="b" />
      <In t={c}><Box x={472} y={150} w={64} h={40} label="W_i" tone="b" size={16} mono /></In>
      <Arrow x1={538} y1={170} x2={576} y2={170} draw={c} tone="b" />
      <In t={c}><Vec x={580} y={162} tone="b" seed={2} /><Txt x={580} y={146} size={14} tone="b" mono>I_e</Txt></In>
      {/* text row */}
      <In t={ta}><Box x={30} y={350} w={180} h={40} label="a dog on the beach" tone="c" size={15} mono r={7} /><Txt x={120} y={406} size={14} anchor="middle" tone="muted">caption</Txt></In>
      <Arrow x1={212} y1={370} x2={228} y2={370} draw={tb} tone="c" />
      <In t={tb}><Box x={230} y={330} w={200} h={80} label="Text encoder" sub="Transformer, 63M params" tone="c" size={19} /></In>
      <Arrow x1={432} y1={370} x2={470} y2={370} draw={tc} tone="c" />
      <In t={tc}><Box x={472} y={350} w={64} h={40} label="W_t" tone="c" size={16} mono /></In>
      <Arrow x1={538} y1={370} x2={576} y2={370} draw={tc} tone="c" />
      <In t={tc}><Vec x={580} y={362} tone="c" seed={5} /><Txt x={580} y={346} size={14} tone="c" mono>T_e</Txt></In>
      {/* shared space */}
      <In t={io(p, 0.62, 0.72)}>
        <circle cx={cx} cy={cy} r={95} fill={col('accent')} fillOpacity={0.06} stroke={col('accent')} strokeWidth={1.6} strokeDasharray="6 5" />
        <Txt x={cx} y={cy + 118} size={15} anchor="middle" tone="accent">shared embedding space</Txt>
      </In>
      <Path d={`M726,170 Q${cx - 40},180 ${cx - 14},${cy - 6}`} draw={meet} tone="b" width={2} />
      <Path d={`M726,370 Q${cx - 40},360 ${cx - 14},${cy + 10}`} draw={meet} tone="c" width={2} />
      {meet > 0.95 && <>
        <rect x={cx - 22} y={cy - 14} width={14} height={14} rx={2} fill={col('b')} />
        <circle cx={cx + 6} cy={cy + 4} r={7} fill={col('c')} />
        <Txt x={cx} y={cy + 36} size={15} anchor="middle" tone="ink">close = a match</Txt>
      </>}
      <In t={io(p, 0.78, 0.88)}>
        <Txt x={50} y={450} size={16} tone="muted">Both vectors are L2-normalised, so their dot product is the cosine similarity.</Txt>
        <Txt x={50} y={476} size={16} tone="muted">W_i and W_t are plain linear projections. Both encoders train from scratch.</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Two separate networks. Training only cares whether matching pairs land close together.</Txt></In>
    </g>
  )
}

// Illustrative 2-D embedding space: five (image, text) pairs that start scattered and end paired.
// Each pair starts on opposite sides of its final spot (angle a), image above caption, so labels don't collide mid-animation.
const PAIRS = ([
  { img: 'dog photo', txt: '“a dog”', c: [0.2, 0.22], a: 220 },
  { img: 'pizza photo', txt: '“a pizza”', c: [0.78, 0.2], a: 210 },
  { img: 'bike photo', txt: '“a bicycle”', c: [0.5, 0.52], a: 260 },
  { img: 'beach photo', txt: '“a beach”', c: [0.16, 0.8], a: -40 },
  { img: 'plane photo', txt: '“a plane”', c: [0.82, 0.82], a: 200 },
] as const).map(d => {
  const dx = 0.14 * Math.cos((d.a * Math.PI) / 180), dy = 0.17 * Math.sin((d.a * Math.PI) / 180)
  return { ...d, si: [d.c[0] + dx, d.c[1] + dy], st: [d.c[0] - dx, d.c[1] - dy] }
})

function EmbeddingSpace({ p }: Frame) {
  const X0 = 70, Y0 = 108, W = 580, H = 380
  const pull = io(p, 0.3, 0.78)
  const px = (u: number) => X0 + u * W, py = (v: number) => Y0 + v * H
  const pos = PAIRS.map(d => ({
    i: [lerp(px(d.si[0]), px(d.c[0]) - 16, pull), lerp(py(d.si[1]), py(d.c[1]), pull)],
    t: [lerp(px(d.st[0]), px(d.c[0]) + 16, pull), lerp(py(d.st[1]), py(d.c[1]), pull)],
  }))
  const lines = io(p, 0.12, 0.28)
  return (
    <g>
      <SceneHead p={p} kicker="The objective" title="Pull matching pairs together, push the rest apart" />
      <rect x={X0} y={Y0} width={W} height={H} rx={12} fill="none" stroke={col('rule')} strokeWidth={1.2} opacity={io(p, 0, 0.1)} />
      {/* dog image: solid line to its caption, dashed lines to the others */}
      {lines > 0 && PAIRS.map((_, j) => (
        <line key={j} x1={pos[0].i[0]} y1={pos[0].i[1]} x2={pos[j].t[0]} y2={pos[j].t[1]}
          stroke={col(j === 0 ? 'accent' : 'muted')} strokeWidth={j === 0 ? 2.5 : 1.2} strokeDasharray={j === 0 ? undefined : '5 5'} opacity={lines * (j === 0 ? 1 : 0.7)} />
      ))}
      {PAIRS.map((d, k) => {
        const t = stagger(p, k, PAIRS.length, 0.02, 0.14, 0.4)
        const tone = TONES[k]
        return (
          <In key={d.img} t={t} dy={0}>
            <rect x={pos[k].i[0] - 8} y={pos[k].i[1] - 8} width={16} height={16} rx={3} fill={col(tone)} />
            <Txt x={pos[k].i[0] - 12} y={pos[k].i[1] - 20} size={13} anchor="middle" tone="muted">{d.img}</Txt>
            <circle cx={pos[k].t[0]} cy={pos[k].t[1]} r={8.5} fill={col(tone)} fillOpacity={0.35} stroke={col(tone)} strokeWidth={2} />
            <Txt x={pos[k].t[0] + 12} y={pos[k].t[1] + 22} size={13} anchor="middle" tone="ink">{d.txt}</Txt>
          </In>
        )
      })}
      <In t={io(p, 0.08, 0.2)} dx={16} dy={0}>
        <rect x={690} y={124} width={16} height={16} rx={3} fill={col('ink')} />
        <Txt x={718} y={132} size={16}>image embedding</Txt>
        <circle cx={698} cy={168} r={8.5} fill={col('ink')} fillOpacity={0.3} stroke={col('ink')} strokeWidth={2} />
        <Txt x={718} y={168} size={16}>text embedding</Txt>
      </In>
      <In t={io(p, 0.18, 0.3)} dx={16} dy={0}>
        <line x1={690} y1={214} x2={730} y2={214} stroke={col('accent')} strokeWidth={2.5} />
        <Txt x={740} y={214} size={16} tone="accent">its caption: pull</Txt>
        <line x1={690} y1={246} x2={730} y2={246} stroke={col('muted')} strokeWidth={1.2} strokeDasharray="5 5" />
        <Txt x={740} y={246} size={16} tone="muted">other captions: push</Txt>
      </In>
      <In t={io(p, 0.6, 0.75)} dx={16} dy={0}>
        <Txt x={690} y={310} size={16} tone="muted">Every image does this</Txt>
        <Txt x={690} y={334} size={16} tone="muted">against every caption</Txt>
        <Txt x={690} y={358} size={16} tone="muted">in the batch, and every</Txt>
        <Txt x={690} y={382} size={16} tone="muted">caption against every image.</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={17} anchor="middle" tone="muted">Illustrative 2-D picture. The best CLIP model's space has 768 dimensions.</Txt></In>
    </g>
  )
}

// Illustrative cosine similarities for a batch of 6: diagonal high, the rest low.
const N6 = 6
const SIM = Array.from({ length: N6 }, (_, i) => Array.from({ length: N6 }, (_, j) => (i === j ? 0.74 + ((i * 3) % 5) * 0.03 : 0.04 + ((i * 7 + j * 5) % 9) * 0.025)))

function SimMatrix({ p }: Frame) {
  const cell = 52, gap = 3, gx = 210, gy = 150
  const step = cell + gap
  const diag = io(p, 0.42, 0.56)
  return (
    <g>
      <SceneHead p={p} kicker="The objective" title="A batch of N pairs gives an N × N score matrix" />
      <In t={io(p, 0.03, 0.12)}><Txt x={gx + (N6 * step) / 2} y={gy - 40} size={15} anchor="middle" tone="c" mono>rows: images · columns: captions</Txt></In>
      {Array.from({ length: N6 }, (_, k) => (
        <g key={k} opacity={io(p, 0.05, 0.15)}>
          <Txt x={gx + k * step + cell / 2} y={gy - 14} size={15} anchor="middle" tone="c" mono>T{k + 1}</Txt>
          <Txt x={gx - 10} y={gy + k * step + cell / 2} size={15} anchor="end" tone="b" mono>I{k + 1}</Txt>
        </g>
      ))}
      <Grid x={gx} y={gy} rows={N6} cols={N6} cell={cell} gap={gap} value={(i, j) => SIM[i][j] * 1.1} show={seg(p, 0.12, 0.4)}
        label={(i, j) => SIM[i][j].toFixed(2)} />
      {diag > 0 && Array.from({ length: N6 }, (_, k) => (
        <rect key={k} x={gx + k * step - 2} y={gy + k * step - 2} width={cell + 4} height={cell + 4} rx={5} fill="none" stroke={col('accent')} strokeWidth={2.5} opacity={diag} />
      ))}
      <In t={io(p, 0.5, 0.62)} dx={16} dy={0}>
        <Txt x={600} y={170} size={19} tone="accent" weight={600}>N positives: the diagonal</Txt>
        <Txt x={600} y={198} size={16} tone="muted">image i really came with caption i</Txt>
        <Txt x={600} y={244} size={19} weight={600}>N² − N negatives: the rest</Txt>
        <Txt x={600} y={272} size={16} tone="muted">every wrong pairing in the batch</Txt>
      </In>
      <In t={io(p, 0.66, 0.8)} dx={16} dy={0}>
        <Txt x={600} y={330} size={16} tone="muted">The paper's batch: N = 32,768</Txt>
        <Txt x={600} y={358} size={16} mono>32,768 positives</Txt>
        <Txt x={600} y={384} size={16} mono>≈ 1.07 billion negatives</Txt>
        <Txt x={600} y={410} size={14} tone="muted">per step (32,768² − 32,768)</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Scores are made up. Training raises the diagonal and lowers everything else.</Txt></In>
    </g>
  )
}

// One image's (illustrative) cosine scores against 5 captions; caption 1 is the true one.
const ROW = [0.30, 0.22, 0.26, 0.18, 0.24]

function LossTemp({ p }: Frame) {
  const cell = 46, gap = 4, gx = 90, gy = 150, step = cell + gap
  const row = io(p, 0.08, 0.2), colH = io(p, 0.22, 0.34)
  // logit scale e^t: 1 -> 14.3 (the paper's init, 1/0.07) -> 100 (the clip)
  const s = p < 0.5 ? 1 : p < 0.68 ? lerp(1, 1 / 0.07, io(p, 0.5, 0.64)) : lerp(1 / 0.07, 100, io(p, 0.7, 0.84))
  const w = softmax(ROW.map(v => v * s))
  const bars = io(p, 0.42, 0.52)
  return (
    <g>
      <SceneHead p={p} kicker="The objective" title="Cross-entropy both ways, with a learned temperature" />
      <Grid x={gx} y={gy} rows={5} cols={5} cell={cell} gap={gap} value={(i, j) => (i === j ? 0.8 : 0.15)} show={io(p, 0.02, 0.1)} />
      <rect x={gx - 4} y={gy + 1 * step - 4} width={5 * step + 4} height={cell + 8} rx={6} fill="none" stroke={col('b')} strokeWidth={2.5} opacity={row} />
      <rect x={gx + 3 * step - 4} y={gy - 4} width={cell + 8} height={5 * step + 4} rx={6} fill="none" stroke={col('c')} strokeWidth={2.5} opacity={colH} />
      <In t={row}><Txt x={gx - 12} y={gy + step + cell / 2} size={15} anchor="end" tone="b" mono>I2</Txt></In>
      <In t={colH}><Txt x={gx + 3 * step + cell / 2} y={gy - 18} size={15} anchor="middle" tone="c" mono>T4</Txt></In>
      <In t={row}><Txt x={gx - 10} y={418} size={16} tone="b">row: softmax, image picks its caption</Txt></In>
      <In t={colH}><Txt x={gx - 10} y={444} size={16} tone="c">column: softmax, caption picks its image</Txt></In>
      <In t={io(p, 0.34, 0.44)}><Txt x={gx - 10} y={476} size={17} mono weight={600}>loss = (loss_img + loss_txt) / 2</Txt></In>

      <In t={io(p, 0.38, 0.48)} dx={16} dy={0}>
        <Txt x={480} y={150} size={17} tone="muted">One image row: logits = cosine × e^t</Txt>
        <Txt x={480} y={188} size={26} tone="accent" mono weight={650}>e^t = {s.toFixed(1)}</Txt>
      </In>
      {ROW.map((v, i) => {
        const y = 224 + i * 44
        const len = w[i] * 300 * bars
        return (
          <In key={i} t={bars}>
            <Txt x={548} y={y + 14} size={15} anchor="end" mono tone={i === 0 ? 'accent' : 'muted'}>{i === 0 ? 'T1 ✓' : `T${i + 1}`}</Txt>
            <Txt x={604} y={y + 14} size={14} anchor="end" mono tone="muted">{v.toFixed(2)}</Txt>
            <rect x={616} y={y + 2} width={Math.max(0, len)} height={24} rx={4} fill={col(i === 0 ? 'accent' : 'b')} fillOpacity={0.85} />
            <Txt x={624 + len} y={y + 14} size={14} mono>{(w[i] * 100).toFixed(0)}%</Txt>
          </In>
        )
      })}
      <In t={io(p, 0.62, 0.7)}><Txt x={480} y={456} size={15} tone="muted">starts at 1/0.07 ≈ 14.3, learned, capped at 100</Txt></In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={17} anchor="middle" tone="muted">Cosines only span −1 to 1. The scale decides how sharp the softmax is. (Scores illustrative.)</Txt></In>
    </g>
  )
}

function Efficiency({ p }: Frame) {
  const steps = [
    { x: 60, y: 380, head: 'Transformer LM', sub: 'write the exact caption', tone: 'muted' as Tone },
    { x: 350, y: 270, head: 'Bag-of-words prediction', sub: 'predict the words, any order', tone: 'b' as Tone },
    { x: 640, y: 160, head: 'Bag-of-words contrastive', sub: 'pick the right caption (CLIP)', tone: 'accent' as Tone },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Why contrastive" title="Matching is a much easier job than writing" />
      {steps.map((s, i) => (
        <In key={s.head} t={io(p, 0.08 + i * 0.22, 0.2 + i * 0.22)}>
          <Box x={s.x} y={s.y} w={260} h={80} label={s.head} sub={s.sub} tone={s.tone} size={18} fill={0.12} />
        </In>
      ))}
      <Path d="M190,378 Q190,310 346,310" draw={io(p, 0.28, 0.4)} tone="b" width={2.5} />
      <In t={io(p, 0.36, 0.46)}><Txt x={200} y={300} size={22} tone="b" weight={650} mono>3× faster</Txt></In>
      <Path d="M480,268 Q480,200 636,200" draw={io(p, 0.5, 0.62)} tone="accent" width={2.5} />
      <In t={io(p, 0.58, 0.68)}><Txt x={490} y={190} size={22} tone="accent" weight={650} mono>another 4×</Txt></In>
      <In t={io(p, 0.7, 0.82)}>
        <Txt x={60} y={140} size={16} tone="muted">Speed of learning zero-shot ImageNet,</Txt>
        <Txt x={60} y={164} size={16} tone="muted">measured per image seen (paper's Figure 2).</Txt>
        <Txt x={640} y={278} size={15} tone="muted">The 63M-param caption model</Txt>
        <Txt x={640} y={300} size={15} tone="muted">already used 2× the compute</Txt>
        <Txt x={640} y={322} size={15} tone="muted">of its ResNet-50 image encoder.</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Captions vary wildly. Picking the right one out of the batch is enough to learn from.</Txt></In>
    </g>
  )
}

const ZS_LABELS = ['plane', 'car', 'dog', 'bird']
const ZS_PROBS = [0.01, 0.02, 0.91, 0.06] // illustrative

function ZeroShot({ p }: Frame) {
  const ys = ZS_LABELS.map((_, i) => 116 + i * 50)
  const enc = io(p, 0.3, 0.4)
  const img = io(p, 0.45, 0.58)
  const sc = io(p, 0.62, 0.8)
  return (
    <g>
      <SceneHead p={p} kicker="Using it" title="Zero-shot: the text encoder writes the classifier" />
      {ZS_LABELS.map((l, i) => (
        <g key={l}>
          <In t={stagger(p, i, 4, 0.04, 0.16, 0.4)}><Token x={40} y={ys[i]} w={90} h={36} text={l} size={16} tone="muted" /></In>
          <Arrow x1={134} y1={ys[i] + 18} x2={166} y2={ys[i] + 18} draw={io(p, 0.14, 0.22)} width={1.5} />
          <In t={stagger(p, i, 4, 0.16, 0.3, 0.4)}><Token x={170} y={ys[i]} w={240} h={36} text={`a photo of a ${l}.`} size={15} tone="c" /></In>
          <Path d={`M412,${ys[i] + 18} C440,${ys[i] + 18} 440,205 466,205`} draw={enc} tone="c" width={1.5} o={0.7} />
          <Path d={`M622,205 C640,205 640,${ys[i] + 18} 660,${ys[i] + 18}`} draw={io(p, 0.36, 0.46)} tone="c" width={1.5} o={0.7} />
          <In t={io(p, 0.38, 0.48)}><Token x={662} y={ys[i]} w={56} h={36} text={`T${i + 1}`} size={16} tone="c" /></In>
        </g>
      ))}
      <In t={enc}><Box x={468} y={160} w={152} h={90} label="Text encoder" sub="run once, cache" tone="c" size={18} /></In>
      <In t={img}><Pic x={40} y={362} w={110} h={80} tone="b" label="your image" /></In>
      <Arrow x1={155} y1={402} x2={464} y2={402} draw={img} tone="b" />
      <In t={img}><Box x={468} y={362} w={152} h={80} label="Image encoder" tone="b" size={18} /></In>
      <Arrow x1={622} y1={402} x2={660} y2={402} draw={img} tone="b" />
      <In t={img}><Token x={662} y={384} w={56} h={36} text="I" size={16} tone="b" /></In>
      <Arrow x1={690} y1={382} x2={690} y2={322} draw={io(p, 0.56, 0.64)} tone="b" />
      <In t={io(p, 0.58, 0.66)}><Txt x={702} y={350} size={14} tone="b" mono>I · T</Txt></In>
      <In t={io(p, 0.6, 0.68)}><Txt x={740} y={100} size={14} tone="muted" mono>softmax</Txt></In>
      {ZS_PROBS.map((v, i) => {
        const len = v * 140 * sc
        return (
          <g key={i} opacity={sc > 0 ? 1 : 0}>
            <rect x={740} y={ys[i] + 6} width={Math.max(0, len)} height={24} rx={4} fill={col(i === 2 ? 'accent' : 'c')} fillOpacity={0.85} />
            <Txt x={748 + len} y={ys[i] + 18} size={15} mono tone={i === 2 ? 'accent' : 'ink'}>{Math.round(v * 100 * sc)}%</Txt>
          </g>
        )
      })}
      <In t={io(p, 0.8, 0.88)}><Txt x={740} y={330} size={18} tone="accent" weight={650}>→ “dog”</Txt></In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={17} anchor="middle" tone="muted">No training on the target dataset. New classes cost one text forward pass. (Probabilities illustrative.)</Txt></In>
    </g>
  )
}

function Prompts({ p }: Frame) {
  return (
    <g>
      <SceneHead p={p} kicker="Using it" title="Prompt engineering and ensembling" />
      <In t={io(p, 0.04, 0.16)}>
        <Txt x={60} y={120} size={17} weight={600}>A bare class name is ambiguous</Txt>
        <Token x={60} y={140} text="crane" size={16} tone="d" />
        <Txt x={160} y={160} size={16} tone="muted">construction crane or the bird?</Txt>
        <Token x={60} y={190} text="boxer" size={16} tone="d" />
        <Txt x={160} y={210} size={16} tone="muted">dog breed or athlete?</Txt>
      </In>
      <In t={io(p, 0.14, 0.26)}>
        <Txt x={60} y={268} size={16} tone="muted">and web captions are sentences,</Txt>
        <Txt x={60} y={292} size={16} tone="muted">rarely a single word.</Txt>
      </In>
      <In t={io(p, 0.62, 0.74)}>
        <Txt x={60} y={350} size={17} weight={600}>Per-task templates help too</Txt>
        <Txt x={60} y={380} size={14} mono tone="c">a photo of a {'{label}'}, a type of pet.</Txt>
        <Txt x={60} y={406} size={14} mono tone="c">a satellite photo of a {'{label}'}.</Txt>
      </In>

      <In t={io(p, 0.2, 0.3)} dx={16} dy={0}>
        <Token x={480} y={104} text="{label}" size={16} tone="muted" />
        <Txt x={600} y={124} size={15} tone="muted">baseline: the class name alone</Txt>
      </In>
      <Arrow x1={520} y1={148} x2={520} y2={170} draw={io(p, 0.28, 0.34)} />
      <In t={io(p, 0.3, 0.42)} dx={16} dy={0}>
        <Token x={480} y={174} text="A photo of a {label}." size={16} tone="c" />
        <Txt x={820} y={194} size={20} tone="c" mono weight={650}>+1.3%</Txt>
      </In>
      <Arrow x1={520} y1={218} x2={520} y2={240} draw={io(p, 0.4, 0.46)} />
      {['A photo of a big {label}.', 'A photo of a small {label}.', '… 80 prompts in total'].map((t, i) => (
        <In key={t} t={io(p, 0.44 + i * 0.04, 0.54 + i * 0.04)} dx={16} dy={0}>
          <Token x={480} y={244 + i * 40} h={34} text={t} size={15} tone="accent" fill={0.14 - i * 0.04} />
        </In>
      ))}
      <In t={io(p, 0.54, 0.62)} dx={16} dy={0}>
        <Txt x={820} y={300} size={20} tone="accent" mono weight={650}>+3.5%</Txt>
        <Txt x={480} y={384} size={14} tone="muted">averaged in embedding space: one cached vector per class</Txt>
      </In>
      <In t={io(p, 0.72, 0.84)} dx={16} dy={0}>
        <Txt x={480} y={438} size={22} tone="accent" weight={650}>Together: almost +5% on ImageNet</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={17} anchor="middle" tone="muted">Across 36 datasets, about 5 points: similar to using 4× more compute, but free at inference.</Txt></In>
    </g>
  )
}

const TABLE1 = [
  { name: 'aYahoo', ng: 72.4, clip: 98.4 },
  { name: 'ImageNet', ng: 11.5, clip: 76.2 },
  { name: 'SUN', ng: 23.0, clip: 58.5 },
]

function Results({ p }: Frame) {
  const t = io(p, 0.1, 0.42)
  const sx = 3.6
  return (
    <g>
      <SceneHead p={p} kicker="Results" title="76.2% on ImageNet without one ImageNet label" />
      <Txt x={60} y={116} size={16} tone="muted" o={io(p, 0.02, 0.1)}>Zero-shot top-1 accuracy (%), paper's Table 1</Txt>
      <In t={io(p, 0.02, 0.1)}>
        <rect x={60} y={132} width={14} height={14} rx={3} fill={col('muted')} />
        <Txt x={80} y={140} size={14} tone="muted">Visual N-Grams (2017)</Txt>
        <rect x={250} y={132} width={14} height={14} rx={3} fill={col('accent')} />
        <Txt x={270} y={140} size={14} tone="muted">CLIP</Txt>
      </In>
      {TABLE1.map((d, i) => {
        const y = 166 + i * 96
        return (
          <g key={d.name}>
            <Txt x={150} y={y + 30} size={17} anchor="end" tone={d.name === 'ImageNet' ? 'ink' : 'muted'} weight={d.name === 'ImageNet' ? 600 : 400}>{d.name}</Txt>
            <rect x={165} y={y + 4} width={d.ng * sx * t} height={22} rx={4} fill={col('muted')} fillOpacity={0.6} />
            <Txt x={173 + d.ng * sx * t} y={y + 15} size={15} mono tone="muted">{(d.ng * t).toFixed(1)}</Txt>
            <rect x={165} y={y + 32} width={d.clip * sx * t} height={26} rx={4} fill={col('accent')} fillOpacity={0.85} />
            <Txt x={173 + d.clip * sx * t} y={y + 45} size={16} mono weight={600}>{(d.clip * t).toFixed(1)}</Txt>
          </g>
        )
      })}
      <In t={io(p, 0.45, 0.58)} dx={20} dy={0}>
        <Box x={620} y={140} w={300} h={96} tone="accent" fill={0.1} />
        <Txt x={640} y={170} size={17} weight={600}>Matches the original ResNet-50</Txt>
        <Txt x={640} y={196} size={15} tone="muted">which trained on all 1.28M labelled</Txt>
        <Txt x={640} y={216} size={15} tone="muted">images. Top-5: 95%.</Txt>
      </In>
      <In t={io(p, 0.56, 0.68)} dx={20} dy={0}>
        <Box x={620} y={250} w={300} h={96} tone="c" fill={0.1} />
        <Txt x={640} y={280} size={17} weight={600}>16 of 27 datasets</Txt>
        <Txt x={640} y={306} size={15} tone="muted">beats a fully supervised linear</Txt>
        <Txt x={640} y={326} size={15} tone="muted">classifier on ResNet-50 features</Txt>
      </In>
      <In t={io(p, 0.66, 0.78)} dx={20} dy={0}>
        <Box x={620} y={360} w={300} h={96} tone="b" fill={0.1} />
        <Txt x={640} y={390} size={17} weight={600}>Zero-shot ≈ 4-shot</Txt>
        <Txt x={640} y={416} size={15} tone="muted">matches a linear probe trained on</Txt>
        <Txt x={640} y={436} size={15} tone="muted">4 examples per class, same features</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={510} size={17} anchor="middle" tone="muted">Best model: ViT-L/14 at 336 px. Not a controlled comparison: 10× the data, ~100× the compute per image.</Txt></In>
    </g>
  )
}

const SHIFT = [
  { name: 'ImageNet', rn: 76.2, clip: 76.2 },
  { name: 'ImageNetV2', rn: 64.3, clip: 70.1 },
  { name: 'ImageNet-R', rn: 37.7, clip: 88.9 },
  { name: 'ObjectNet', rn: 32.6, clip: 72.3 },
  { name: 'ImageNet Sketch', rn: 25.2, clip: 60.2 },
  { name: 'ImageNet-A', rn: 2.7, clip: 77.1 },
]

function Robustness({ p }: Frame) {
  const sx = 3.6, x0 = 200
  return (
    <g>
      <SceneHead p={p} kicker="Results" title="Same ImageNet score, far sturdier off ImageNet" />
      <In t={io(p, 0.02, 0.1)}>
        <rect x={x0} y={104} width={14} height={14} rx={3} fill={col('b')} />
        <Txt x={x0 + 20} y={112} size={14} tone="muted">ResNet-101 (supervised)</Txt>
        <rect x={x0 + 210} y={104} width={14} height={14} rx={3} fill={col('accent')} />
        <Txt x={x0 + 230} y={112} size={14} tone="muted">zero-shot CLIP · top-1 %</Txt>
      </In>
      {SHIFT.map((d, i) => {
        const y = 132 + i * 58
        const t = stagger(p, i, SHIFT.length, 0.08, 0.62, 0.45)
        return (
          <g key={d.name} opacity={t > 0 ? 1 : 0}>
            <Txt x={x0 - 12} y={y + 22} size={16} anchor="end" tone={i === 0 ? 'ink' : 'muted'}>{d.name}</Txt>
            <rect x={x0} y={y + 2} width={d.rn * sx * t} height={18} rx={3} fill={col('b')} fillOpacity={0.8} />
            <Txt x={x0 + 8 + d.rn * sx * t} y={y + 11} size={14} mono tone="muted">{d.rn.toFixed(1)}</Txt>
            <rect x={x0} y={y + 24} width={d.clip * sx * t} height={20} rx={3} fill={col('accent')} fillOpacity={0.85} />
            <Txt x={x0 + 8 + d.clip * sx * t} y={y + 34} size={14} mono>{d.clip.toFixed(1)}</Txt>
          </g>
        )
      })}
      <In t={io(p, 0.64, 0.76)} dx={16} dy={0}>
        <Box x={690} y={150} w={240} h={110} tone="accent" fill={0.1} />
        <Txt x={810} y={186} size={30} anchor="middle" tone="accent" weight={650} mono>up to 75%</Txt>
        <Txt x={810} y={222} size={15} anchor="middle" tone="muted">smaller robustness gap</Txt>
        <Txt x={810} y={242} size={15} anchor="middle" tone="muted">across 7 shifted datasets</Txt>
      </In>
      <In t={io(p, 0.74, 0.86)} dx={16} dy={0}>
        <Box x={690} y={280} w={240} h={130} tone="d" fill={0.1} />
        <Txt x={810} y={310} size={16} anchor="middle" weight={600}>Fit it to ImageNet:</Txt>
        <Txt x={810} y={338} size={15} anchor="middle" tone="muted">ImageNet +9.2% to 85.4%,</Txt>
        <Txt x={810} y={360} size={15} anchor="middle" tone="muted">average under shift</Txt>
        <Txt x={810} y={382} size={15} anchor="middle" tone="muted">slightly goes down</Txt>
      </In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={515} size={17} anchor="middle" tone="muted">Paper's Figure 13: the best CLIP vs a ResNet-101 with the same 76.2% on ImageNet.</Txt></In>
    </g>
  )
}

function Limits({ p }: Frame) {
  const cards: [string, string, Tone][] = [
    ['Fine-grained, counting', 'Weak on car models, flower species, aircraft variants, and on counting objects. Near random on some novel tasks.', 'b'],
    ['MNIST: 88%', 'Handwritten digits barely appear in its web data. Logistic regression on raw pixels beats zero-shot CLIP.', 'c'],
    ['Data and compute hungry', '12.8 billion images seen in training. The authors estimate ~1000× more compute to reach state of the art zero-shot.', 'd'],
    ['Social biases', 'In FairFace probes it put 16.5% of men vs 9.8% of women into crime-related classes. Class wording changes the harm.', 'accent'],
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Limits" title="What the paper says CLIP is bad at" />
      {cards.map(([h, b, tone], i) => (
        <In key={h} t={stagger(p, i, 4, 0.05, 0.65, 0.4)}>
          <Card x={60 + (i % 2) * 430} y={110 + Math.floor(i / 2) * 185} w={410} h={168} tone={tone} head={h} body={b} />
        </In>
      ))}
      <In t={io(p, 0.82, 0.94)}><Txt x={480} y={515} size={17} anchor="middle" tone="muted">It can also only pick from the labels you give it. It cannot describe an image in its own words.</Txt></In>
    </g>
  )
}

function Takeaways({ p }: Frame) {
  const cards: [string, string, Tone][] = [
    ['Search, tag, dedupe', 'Two encoders and a vector index give text-to-image search, zero-shot tagging and near-duplicate detection.', 'accent'],
    ['Same recipe as RAG', 'Text embedding models for retrieval are trained the same way: two towers, one space, in-batch negatives.', 'b'],
    ['Image generation', "CLIP's text encoder conditions Stable Diffusion. Prompts become vectors in CLIP's space.", 'c'],
    ['Eyes of multimodal LLMs', 'CLIP-style vision towers feed many vision-language models. SigLIP swaps the softmax for a sigmoid loss.', 'd'],
  ]
  return (
    <g>
      <SceneHead p={p} kicker="What it means for you" title="Where CLIP shows up today" />
      {cards.map(([h, b, tone], i) => (
        <In key={h} t={stagger(p, i, 4, 0.05, 0.6, 0.4)}>
          <Card x={60 + (i % 2) * 430} y={110 + Math.floor(i / 2) * 185} w={410} h={168} tone={tone} head={h} body={b} />
        </In>
      ))}
      <In t={io(p, 0.75, 0.9)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Next in the series: Faiss, the index that finds nearest neighbours among billions.</Txt></In>
    </g>
  )
}

// ---------- module ----------

const scenes: Scene[] = [
  { title: 'Title', View: Intro, ms: 6500, say: 'CLIP, from OpenAI in 2021. It trains an image model and a text model together, so pictures and sentences end up in the same space.' },
  { title: 'Fixed labels', View: FixedLabels, say: 'Standard vision models predict a fixed list of classes, like the 1000 in ImageNet. Ask about anything outside that list and there is simply no output for it. The fix was always the same: collect and label a new dataset, then retrain.' },
  { title: '400M web pairs', View: WebPairs, say: 'The internet already labels images for free: people write captions. OpenAI collected 400 million image and text pairs, using half a million search queries. No labelling team. The caption is the label.' },
  { title: 'Two encoders', View: TwoEncoders, say: 'CLIP has two networks. An image encoder, a ResNet or a Vision Transformer, and a text Transformer. Each ends in a linear projection into the same embedding space, and both vectors are normalised, so similarity is just a dot product.' },
  { title: 'Pull and push', View: EmbeddingSpace, say: 'Training moves those vectors. Each image is pulled toward its own caption and pushed away from every other caption in the batch. After enough of this, matching pictures and sentences sit next to each other.' },
  { title: 'The N by N matrix', View: SimMatrix, say: 'In a batch of N pairs, compare every image with every caption. That gives an N by N matrix. The diagonal holds the real pairs, everything else is a wrong pairing. With the paper\'s batch of 32,768, that is about a billion negatives per step.' },
  { title: 'Loss and temperature', View: LossTemp, say: 'The loss is cross-entropy in both directions. Each row is an image choosing its caption, each column a caption choosing its image, and the two are averaged. A learned temperature scales the cosines before softmax. It starts at about 14 and is capped at 100.' },
  { title: 'Why contrastive', View: Efficiency, say: 'The authors first tried generating the caption. A Transformer language model learned three times slower than simply predicting the bag of words. Switching to the contrastive goal, just picking the right caption, was another four times faster.' },
  { title: 'Zero-shot classifier', View: ZeroShot, say: 'Now classification needs no training. Put each class name into a sentence, a photo of a dog, and embed it once. Embed the image, compare it with every class vector, and take the closest. The text encoder has written the classifier.' },
  { title: 'Prompt engineering', View: Prompts, say: 'Wording matters. A bare word like crane is ambiguous. The template, a photo of a label, adds 1.3 points on ImageNet. Averaging 80 different prompts adds another 3.5. Together almost five points, for free.' },
  { title: 'Results', View: Results, say: 'Zero-shot, CLIP gets 76.2 percent on ImageNet, matching the original ResNet-50 without using any of its 1.28 million training images. The previous zero-shot result was 11.5. It also beats a supervised linear classifier on ResNet-50 features on 16 of 27 datasets.' },
  { title: 'Robustness', View: Robustness, say: 'The bigger surprise is robustness. A ResNet-101 with the same ImageNet score collapses on sketches, renditions and adversarial images. CLIP holds up, shrinking the gap by up to 75 percent. Fitting CLIP to ImageNet raises ImageNet accuracy but not accuracy under shift.' },
  { title: 'Limits', View: Limits, say: 'The paper is frank about limits. CLIP is weak at fine-grained classes and at counting. It gets only 88 percent on handwritten digits. It needs enormous data and compute. And it picks up social biases from the web.' },
  { title: 'Takeaways', View: Takeaways, say: 'Where this shows up today. Image search, tagging and deduplication with two encoders and a vector index. The same recipe trains text embedding models for retrieval. CLIP\'s text encoder steers Stable Diffusion, and CLIP-style vision towers feed multimodal language models.' },
]

export const deck = { title: 'CLIP', subtitle: 'Images and text in one embedding space, scene by scene', scenes }

export const figures: PaperModule['figures'] = {
  'fixed-labels': { caption: 'A classifier has one output per class it was trained on. A new concept has nowhere to go.', ms: 7000, h: 540, View: FixedLabels },
  'web-pairs': { caption: 'CLIP learns from 400 million (image, caption) pairs found on the web. Captions shown are illustrative.', ms: 6500, h: 540, View: WebPairs },
  'two-encoders': { caption: 'An image encoder and a text encoder, each with a linear projection into one shared space.', ms: 7500, h: 540, View: TwoEncoders },
  'embedding-space': { caption: 'Contrastive training pulls each image toward its caption and away from the others (illustrative 2-D picture).', ms: 7500, h: 540, View: EmbeddingSpace },
  'similarity-matrix': { caption: 'N pairs give an N × N matrix of cosine similarities. The diagonal is the real pairs (made-up values).', ms: 7500, h: 540, View: SimMatrix },
  'loss-temperature': { caption: 'Cross-entropy over rows and columns, averaged. The learned scale e^t sharpens the softmax (illustrative scores).', ms: 9000, h: 540, View: LossTemp },
  'contrastive-efficiency': { caption: 'From the paper\'s Figure 2: bag-of-words prediction learns 3× faster than a caption language model, contrastive another 4×.', ms: 7000, h: 540, View: Efficiency },
  'zero-shot': { caption: 'Class names become prompts, prompts become vectors, the closest vector wins (probabilities illustrative).', ms: 8000, h: 540, View: ZeroShot },
  'prompt-ensembling': { caption: 'A template adds 1.3% on ImageNet, an 80-prompt ensemble another 3.5%.', ms: 7500, h: 540, View: Prompts },
  'robustness': { caption: 'Paper\'s Figure 13: zero-shot CLIP vs a ResNet-101 with the same ImageNet accuracy, on shifted datasets.', ms: 7500, h: 540, View: Robustness },
}
