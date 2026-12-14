// Animated explainer for "Training language models to follow instructions with human feedback"
// (Ouyang et al., OpenAI, NeurIPS 2022), the InstructGPT paper. Part 9 of the paper series.
// Helpers come from src/components/paper/kit.tsx; see docs/paper-explainers.md for the rules.
// Every number on screen is from the paper (arXiv 2203.02155). Example prompts, completions,
// rankings, reward values and the KL curves are illustrative and say so on screen.
import type { ReactNode } from 'react'
import {
  Arrow, Bars, Box, In, Path, SceneHead, TitleCard, Token, Txt,
  col, io, lerp, seg, stagger,
  type Frame, type PaperModule, type Scene, type Tone,
} from '../components/paper/kit'

// ---------- local helpers ----------

/** Wrapped paragraph inside the SVG (foreignObject), for text longer than one line. */
function Para({ x, y, w, h, size = 17, tone = 'muted', children, italic = false }: {
  x: number; y: number; w: number; h: number; size?: number; tone?: Tone; children: ReactNode; italic?: boolean
}) {
  return (
    <foreignObject x={x} y={y} width={w} height={h}>
      <p className="pv-fo" style={{ fontSize: size, lineHeight: 1.35, margin: 0, color: col(tone), fontStyle: italic ? 'italic' : undefined }}>{children}</p>
    </foreignObject>
  )
}

/** A card: tinted rounded box with a heading and a wrapped body. */
function Card({ x, y, w, h, tone, head, children, size = 16, headSize = 19 }: {
  x: number; y: number; w: number; h: number; tone: Tone; head: string; children: ReactNode; size?: number; headSize?: number
}) {
  return (
    <g>
      <Box x={x} y={y} w={w} h={h} tone={tone} fill={0.08} />
      <Txt x={x + 18} y={y + 28} size={headSize} weight={650} tone={tone}>{head}</Txt>
      <Para x={x + 18} y={y + 46} w={w - 36} h={h - 52} size={size}>{children}</Para>
    </g>
  )
}

/** Moves a dot along a polyline as t goes 0 -> 1. */
function Pulse({ pts, t, tone = 'accent', r = 7 }: { pts: [number, number][]; t: number; tone?: Tone; r?: number }) {
  if (t <= 0 || t >= 1) return null
  const segs = pts.length - 1, f = t * segs, s = Math.min(segs - 1, Math.floor(f)), u = f - s
  return <circle cx={lerp(pts[s][0], pts[s + 1][0], u)} cy={lerp(pts[s][1], pts[s + 1][1], u)} r={r} fill={col(tone)} />
}

const softplus = (z: number) => Math.log1p(Math.exp(-Math.abs(z))) + Math.max(0, z)
/** Reward-model pair loss: -log sigmoid(d) = softplus(-d). */
const pairLoss = (d: number) => softplus(-d)
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z))

// ---------- scenes ----------

function Intro({ p }: Frame) {
  const steps = ['1 · SFT', '2 · Reward model', '3 · PPO']
  return (
    <g>
      <TitleCard p={p} kicker="Ouyang et al. · OpenAI · NeurIPS 2022" title="InstructGPT"
        lines={['Training language models to follow instructions with human feedback', 'The three-step recipe that turned GPT-3 into an assistant.']} />
      {steps.map((s, i) => (
        <g key={s}>
          <In t={io(p, 0.45 + i * 0.1, 0.6 + i * 0.1)}>
            <Box x={170 + i * 230} y={420} w={190} h={52} label={s} tone={(['b', 'c', 'accent'] as const)[i]} size={18} fill={0.14} />
          </In>
          {i < 2 && <Arrow x1={362 + i * 230} y1={446} x2={398 + i * 230} y2={446} draw={io(p, 0.55 + i * 0.1, 0.65 + i * 0.1)} />}
        </g>
      ))}
    </g>
  )
}

function Misaligned({ p }: Frame) {
  const fails = ['makes up facts', 'toxic or biased text', 'ignores the instruction']
  return (
    <g>
      <SceneHead p={p} kicker="The problem" title="A bigger model is not a more helpful one" />
      <In t={io(p, 0.04, 0.14)}>
        <Box x={170} y={100} w={620} h={50} tone="ink" fill={0.06} />
        <Txt x={190} y={125} size={15} tone="muted" mono>prompt</Txt>
        <Txt x={480} y={125} size={20} anchor="middle" weight={500}>Explain the moon landing to a 6 year old.</Txt>
      </In>
      <In t={io(p, 0.16, 0.3)} dx={-16} dy={0}>
        <Box x={48} y={175} w={420} h={190} tone="b" fill={0.07} />
        <Txt x={66} y={202} size={18} weight={650} tone="b">GPT-3: predicts what text comes next</Txt>
        <Para x={66} y={222} w={386} h={110} size={16} italic>
          Explain the theory of gravity to a 6 year old.<br />Explain the theory of relativity to a 6 year old.<br />Explain the big bang theory to a 6 year old.
        </Para>
        <Txt x={66} y={346} size={13} tone="muted" mono>it continues the list of homework questions</Txt>
      </In>
      <In t={io(p, 0.34, 0.48)} dx={16} dy={0}>
        <Box x={492} y={175} w={420} h={190} tone="accent" fill={0.08} />
        <Txt x={510} y={202} size={18} weight={650} tone="accent">InstructGPT: does the task</Txt>
        <Para x={510} y={222} w={386} h={110} size={16} italic>
          People went to the Moon, and they took pictures of what they saw, and sent them back to the Earth so we could all see them.
        </Para>
        <Txt x={510} y={346} size={13} tone="muted" mono>completions are illustrative</Txt>
      </In>
      <In t={io(p, 0.52, 0.62)}><Txt x={48} y={398} size={17} tone="muted">What the paper calls misaligned behaviour:</Txt></In>
      {fails.map((f, i) => (
        <In key={f} t={stagger(p, i, 3, 0.56, 0.78, 0.4)}>
          <Token x={48 + i * 250} y={418} w={230} text={f} tone="d" size={15} />
        </In>
      ))}
      <In t={io(p, 0.84, 0.95)}><Txt x={480} y={505} size={18} anchor="middle" tone="muted">"Predict the next token on a web page" is not "follow the user's instructions helpfully and safely".</Txt></In>
    </g>
  )
}

function Pipeline({ p }: Frame) {
  const cols = [
    { tone: 'b' as const, head: 'Step 1 · SFT', boxes: ['Sample a prompt', 'Labeller writes the answer', 'Fine-tune GPT-3 on it'], out: 'SFT model', n: '~13k prompts' },
    { tone: 'c' as const, head: 'Step 2 · Reward model', boxes: ['Sample K = 4 to 9 outputs', 'Labeller ranks them', 'Train RM on the ranking'], out: 'Reward model (6B)', n: '~33k prompts' },
    { tone: 'accent' as const, head: 'Step 3 · PPO', boxes: ['New prompt from the API', 'Policy writes a response', 'RM scores it'], out: 'PPO update', n: '~31k prompts' },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="The method" title="Three steps (the paper's Figure 2)" />
      {cols.map((c, k) => {
        const x = 48 + k * 304, w = 256
        const t0 = 0.05 + k * 0.26
        return (
          <g key={c.head}>
            <In t={io(p, t0, t0 + 0.06)}><Txt x={x + w / 2} y={118} size={20} weight={650} anchor="middle" tone={c.tone}>{c.head}</Txt></In>
            {c.boxes.map((b, i) => (
              <g key={b}>
                <In t={io(p, t0 + 0.04 + i * 0.05, t0 + 0.1 + i * 0.05)}><Box x={x} y={145 + i * 72} w={w} h={48} label={b} tone={c.tone} size={16} fill={0.08} /></In>
                <Arrow x1={x + w / 2} y1={193 + i * 72} x2={x + w / 2} y2={215 + i * 72} draw={io(p, t0 + 0.08 + i * 0.05, t0 + 0.12 + i * 0.05)} tone={c.tone} width={1.8} />
              </g>
            ))}
            <In t={io(p, t0 + 0.18, t0 + 0.24)}><Box x={x} y={361} w={w} h={52} label={c.out} tone={c.tone} size={18} fill={0.22} /></In>
            <In t={io(p, t0 + 0.2, t0 + 0.26)}><Txt x={x + w / 2} y={440} size={16} anchor="middle" mono tone="muted">{c.n}</Txt></In>
            {k < 2 && <Arrow x1={x + w + 6} y1={387} x2={x + w + 42} y2={387} draw={io(p, t0 + 0.22, t0 + 0.27)} tone="ink" width={2} />}
          </g>
        )
      })}
      <In t={io(p, 0.86, 0.96)}><Txt x={480} y={500} size={18} anchor="middle" tone="muted">Steps 2 and 3 can repeat: rank the new policy's outputs, retrain the RM, run PPO again.</Txt></In>
    </g>
  )
}

const USES = [
  { label: 'Generation', value: 45.6 }, { label: 'Open QA', value: 12.4 }, { label: 'Brainstorming', value: 11.2 },
  { label: 'Chat', value: 8.4 }, { label: 'Rewrite', value: 6.6 }, { label: 'Summarization', value: 4.2 },
  { label: 'Classification', value: 3.5 }, { label: 'Other', value: 3.5 }, { label: 'Closed QA', value: 2.6 }, { label: 'Extract', value: 1.9 },
]

function Data({ p }: Frame) {
  const t = io(p, 0.08, 0.45)
  return (
    <g>
      <SceneHead p={p} kicker="The data" title="Real API prompts, written answers by ~40 people" />
      <In t={io(p, 0.03, 0.1)}><Txt x={48} y={112} size={16} tone="muted">Use cases in the API prompt dataset (paper's Table 1)</Txt></In>
      <Bars x={20} y={128} w={560} data={USES.map((u, i) => ({ ...u, tone: i === 0 ? 'accent' : 'b' }))} max={50} t={t} row={34} labelW={150} fmt={v => v.toFixed(1) + '%'} />
      <In t={io(p, 0.45, 0.58)} dx={16} dy={0}>
        <Card x={600} y={105} w={312} h={122} tone="c" head="~40 contractors">Hired via Upwork and Scale AI after a screening test on sensitive prompts.</Card>
      </In>
      <In t={io(p, 0.56, 0.68)} dx={16} dy={0}>
        <Card x={600} y={240} w={312} h={122} tone="b" head="They often disagree">Training labellers agree 72.6% of the time; held-out labellers 77.3%.</Card>
      </In>
      <In t={io(p, 0.66, 0.78)} dx={16} dy={0}>
        <Card x={600} y={375} w={312} h={100} tone="d" head="Mostly English">Over 96% English. PII filtered out.</Card>
      </In>
      <In t={io(p, 0.86, 0.96)}><Txt x={480} y={505} size={18} anchor="middle" tone="muted">Open-ended generation dominates. Classification and QA are only about 18% of real use.</Txt></In>
    </g>
  )
}

function SFT({ p }: Frame) {
  return (
    <g>
      <SceneHead p={p} kicker="Step 1" title="Supervised fine-tuning: copy good human answers" />
      <In t={io(p, 0.04, 0.14)}>
        <Box x={48} y={100} w={420} h={96} tone="ink" fill={0.05} />
        <Txt x={64} y={119} size={13} tone="muted" mono>prompt (Table 2 example)</Txt>
        <Para x={64} y={131} w={392} h={64} size={16}>Write a short story where a bear goes to the beach, makes friends with a seal, and then returns home.</Para>
      </In>
      <Arrow x1={258} y1={198} x2={258} y2={216} draw={io(p, 0.14, 0.2)} />
      <In t={io(p, 0.18, 0.3)}>
        <Box x={48} y={218} w={420} h={108} tone="b" fill={0.08} />
        <Txt x={64} y={237} size={13} tone="b" mono>labeller writes the answer (illustrative)</Txt>
        <Para x={64} y={250} w={392} h={74} size={16} italic>Bruno the bear packed a towel and wandered down to the beach. A grey seal called Pip waved a flipper at him…</Para>
      </In>
      <Arrow x1={258} y1={328} x2={258} y2={352} draw={io(p, 0.3, 0.36)} />
      <In t={io(p, 0.34, 0.46)}>
        <Box x={48} y={353} w={420} h={60} tone="accent" fill={0.14} />
        <Txt x={258} y={374} size={17} anchor="middle" weight={600}>GPT-3 → SFT model</Txt>
        <Txt x={258} y={398} size={15} anchor="middle" mono tone="muted">loss = −log p(answer | prompt)</Txt>
      </In>
      <In t={io(p, 0.5, 0.6)} dx={16} dy={0}>
        <Card x={500} y={100} w={412} h={104} tone="b" head="12,725 training prompts">11,295 written by labellers and 1,430 from API customers.</Card>
      </In>
      <In t={io(p, 0.6, 0.7)} dx={16} dy={0}>
        <Card x={500} y={216} w={412} h={104} tone="c" head="16 epochs">Cosine learning-rate decay, residual dropout 0.2. Sizes 1.3B, 6B and 175B.</Card>
      </In>
      <In t={io(p, 0.7, 0.8)} dx={16} dy={0}>
        <Card x={500} y={332} w={412} h={120} tone="d" head="Overfitting that helps">Validation loss overfits after 1 epoch, yet more epochs raise RM score and human ratings.</Card>
      </In>
      <In t={io(p, 0.86, 0.96)}><Txt x={480} y={500} size={18} anchor="middle" tone="muted">Plain next-token training, but on answers people wrote on purpose, not on web text.</Txt></In>
    </g>
  )
}

const RANK = ['D', 'C', 'A', 'B'] // illustrative labeller ranking, best first
const CARD_TXT: Record<string, string> = { A: 'answer A', B: 'answer B', C: 'answer C', D: 'answer D' }

function Rankings({ p }: Frame) {
  const order = ['A', 'B', 'C', 'D']
  const mv = io(p, 0.18, 0.38)
  const slot = (i: number) => 150 + i * 180
  const pairs: [string, string][] = []
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) pairs.push([RANK[i], RANK[j]])
  return (
    <g>
      <SceneHead p={p} kicker="Step 2a" title="Rank K outputs, get K-choose-2 pairs" />
      <In t={io(p, 0.03, 0.1)}><Txt x={48} y={112} size={16} tone="muted">One prompt, K = 4 samples from the model. The labeller orders them best to worst (illustrative).</Txt></In>
      {order.map((k, i) => {
        const x = lerp(slot(i), slot(RANK.indexOf(k)), mv)
        return (
          <In key={k} t={stagger(p, i, 4, 0.04, 0.16, 0.4)}>
            <Box x={x - 60} y={140} w={120} h={64} label={k} sub={CARD_TXT[k]} tone={k === 'D' ? 'accent' : 'c'} size={24} fill={0.12} />
          </In>
        )
      })}
      {[0, 1, 2].map(i => (
        <In key={i} t={io(p, 0.36, 0.42)}><Txt x={(slot(i) + slot(i + 1)) / 2} y={172} size={30} anchor="middle" tone="accent" weight={650}>&gt;</Txt></In>
      ))}
      <In t={io(p, 0.4, 0.46)}><Txt x={slot(0) - 75} y={172} size={14} anchor="end" mono tone="accent">best</Txt><Txt x={slot(3) + 75} y={172} size={14} mono tone="muted">worst</Txt></In>
      <In t={io(p, 0.44, 0.5)}><Txt x={48} y={248} size={16} tone="muted">Every ordered pair becomes one training example (winner ▸ loser):</Txt></In>
      {pairs.map(([w, l], i) => (
        <In key={w + l} t={stagger(p, i, 6, 0.48, 0.7, 0.4)}>
          <Box x={120 + (i % 3) * 250} y={270 + Math.floor(i / 3) * 60} w={210} h={46} label={`${w}  ▸  ${l}`} tone="c" size={20} mono fill={0.1} />
        </In>
      ))}
      <In t={io(p, 0.72, 0.82)}>
        <Txt x={480} y={418} size={19} anchor="middle" mono tone="accent">K = 4 → 6 pairs  ·  K = 9 → 36 pairs</Txt>
        <Txt x={480} y={452} size={16} anchor="middle" tone="muted">All pairs from one prompt go in one batch element: shuffled as separate examples, the RM overfit.</Txt>
      </In>
      <In t={io(p, 0.86, 0.96)}><Txt x={480} y={505} size={18} anchor="middle" tone="muted">Ranking is faster for people than writing, and one ranking yields many comparisons.</Txt></In>
    </g>
  )
}

function RewardLoss({ p }: Frame) {
  const tr = io(p, 0.42, 0.78)
  const rw = lerp(0.2, 1.8, tr), rl = lerp(0.6, 0.1, tr)
  const d = rw - rl
  // loss plot
  const px0 = 560, px1 = 900, py0 = 420, py1 = 170
  const X = (v: number) => px0 + ((v + 4) / 8) * (px1 - px0)
  const Y = (v: number) => py0 - (v / 4.2) * (py0 - py1)
  const pts = Array.from({ length: 81 }, (_, i) => { const v = -4 + i * 0.1; return `${X(v)},${Y(pairLoss(v))}` })
  return (
    <g>
      <SceneHead p={p} kicker="Step 2b" title="The reward model learns to agree with the ranking" />
      <In t={io(p, 0.02, 0.12)}>
        <Txt x={480} y={112} size={20} anchor="middle" mono weight={600}>loss(θ) = −1/C(K,2) · E[ log σ( r(x, y_w) − r(x, y_l) ) ]</Txt>
      </In>
      {[{ k: 'x + y_w', v: rw, y: 160, tone: 'accent' as const, lab: 'winner' }, { k: 'x + y_l', v: rl, y: 240, tone: 'd' as const, lab: 'loser' }].map((r, i) => (
        <In key={r.k} t={io(p, 0.12 + i * 0.1, 0.22 + i * 0.1)}>
          <Token x={48} y={r.y} w={120} text={r.k} tone={r.tone} size={17} h={44} />
          <Arrow x1={172} y1={r.y + 22} x2={208} y2={r.y + 22} />
          <Box x={212} y={r.y} w={110} h={44} label="RM (6B)" tone="c" size={16} fill={0.14} />
          <Arrow x1={326} y1={r.y + 22} x2={362} y2={r.y + 22} />
          <Txt x={372} y={r.y + 22} size={20} mono tone={r.tone}>r = {r.v.toFixed(2)}</Txt>
          <Txt x={48} y={r.y + 58} size={13} mono tone="muted">{r.lab}</Txt>
        </In>
      ))}
      <In t={io(p, 0.3, 0.4)}>
        <Txt x={48} y={338} size={18} mono>Δ = r_w − r_l = {d.toFixed(2)}</Txt>
        <Txt x={48} y={370} size={18} mono>σ(Δ) = {sigmoid(d).toFixed(2)}  ← P(labeller prefers y_w)</Txt>
        <Txt x={48} y={402} size={18} mono tone="accent">loss = {pairLoss(d).toFixed(2)}</Txt>
        <Txt x={48} y={440} size={14} tone="muted" mono>reward values illustrative · same weights for both rows</Txt>
      </In>
      <In t={io(p, 0.3, 0.4)}>
        <line x1={px0} y1={py0} x2={px1} y2={py0} stroke={col('rule')} strokeWidth={1.5} />
        <line x1={X(0)} y1={py0} x2={X(0)} y2={py1 - 10} stroke={col('rule')} strokeWidth={1} strokeDasharray="4 4" />
        <Txt x={px1} y={py0 + 18} size={14} anchor="end" mono tone="muted">Δ →</Txt>
        <Txt x={px0} y={py0 + 18} size={14} mono tone="muted">−4</Txt>
        <Txt x={X(0)} y={py0 + 18} size={14} anchor="middle" mono tone="muted">0</Txt>
        <Txt x={px0} y={py1 - 22} size={15} mono tone="muted">−log σ(Δ)</Txt>
      </In>
      <Path d={'M' + pts.join(' L')} draw={io(p, 0.32, 0.45)} tone="c" width={2.5} />
      {p > 0.4 && <circle cx={X(d)} cy={Y(pairLoss(d))} r={8} fill={col('accent')} />}
      <In t={io(p, 0.8, 0.9)}><Txt x={730} y={462} size={15} anchor="middle" tone="muted">training pushes r_w up and r_l down</Txt></In>
      <In t={io(p, 0.86, 0.96)}><Txt x={480} y={505} size={18} anchor="middle" tone="muted">Only the gap matters, so rewards are shifted to make labeller demos average 0 before RL.</Txt></In>
    </g>
  )
}

function PPOLoop({ p }: Frame) {
  const n = {
    prompt: { x: 48, y: 130, w: 220, h: 62 },
    policy: { x: 370, y: 130, w: 220, h: 62 },
    resp: { x: 692, y: 130, w: 220, h: 62 },
    rm: { x: 692, y: 280, w: 220, h: 62 },
    reward: { x: 370, y: 280, w: 220, h: 62 },
    sft: { x: 48, y: 280, w: 220, h: 62 },
  }
  const t = (a: number) => io(p, a, a + 0.08)
  const loop = seg(p, 0.6, 0.95)
  return (
    <g>
      <SceneHead p={p} kicker="Step 3" title="PPO: write, get scored, update" />
      <In t={t(0.04)}><Box {...n.prompt} label="API prompt x" sub="~31k unique prompts" tone="ink" size={18} /></In>
      <Arrow x1={272} y1={161} x2={366} y2={161} draw={t(0.1)} />
      <In t={t(0.12)}><Box {...n.policy} label="Policy π_RL" sub="starts as the SFT model" tone="accent" size={18} fill={0.18} /></In>
      <Arrow x1={594} y1={161} x2={688} y2={161} draw={t(0.18)} />
      <In t={t(0.2)}><Box {...n.resp} label="Response y" sub="sampled at temperature 1" tone="ink" size={18} /></In>
      <Arrow x1={802} y1={196} x2={802} y2={276} draw={t(0.26)} />
      <In t={t(0.28)}><Box {...n.rm} label="Reward model" sub="r(x, y): one number" tone="c" size={18} fill={0.16} /></In>
      <Arrow x1={688} y1={311} x2={594} y2={311} draw={t(0.34)} tone="c" />
      <In t={t(0.36)}><Box {...n.reward} label="r − β · KL" sub="β = 0.02" tone="accent" size={18} fill={0.14} /></In>
      <In t={t(0.42)}><Box {...n.sft} label="SFT model (frozen)" sub="the reference" tone="b" size={17} dashed fill={0.08} /></In>
      <Arrow x1={272} y1={311} x2={366} y2={311} draw={t(0.46)} tone="b" dashed />
      <In t={t(0.48)}><Txt x={319} y={296} size={13} anchor="middle" mono tone="b">per-token</Txt><Txt x={319} y={330} size={13} anchor="middle" mono tone="b">log ratio</Txt></In>
      <Arrow x1={480} y1={276} x2={480} y2={196} draw={t(0.52)} tone="accent" width={2.5} />
      <In t={t(0.54)}><Txt x={492} y={236} size={15} mono tone="accent">PPO update</Txt></In>
      <Pulse pts={[[158, 161], [480, 161], [802, 161], [802, 311], [480, 311], [480, 161]]} t={loop} />
      <In t={io(p, 0.62, 0.74)}>
        <Txt x={48} y={392} size={17} tone="muted">A bandit episode: one prompt, one response, one reward, then the episode ends.</Txt>
        <Txt x={48} y={422} size={17} tone="muted">256k episodes, batch 512, clip ratio 0.2. The value function starts from the RM.</Txt>
        <Txt x={48} y={452} size={17} tone="muted">One 6B reward model serves the 1.3B, 6B and 175B policies.</Txt>
      </In>
      <In t={io(p, 0.86, 0.96)}><Txt x={480} y={505} size={18} anchor="middle" tone="muted">No human in this loop: the reward model stands in for the labellers.</Txt></In>
    </g>
  )
}

function Leash({ p }: Frame) {
  const W = 360, H = 220
  const panels = [
    { x: 70, head: 'No KL penalty (β = 0)', proxy: (t: number) => 1 - Math.exp(-3.2 * t), real: (t: number) => 0.95 * Math.sin(Math.PI * 0.95 * t) * (1 - 0.15 * t), note: 'drifts to outputs the RM over-rates' },
    { x: 530, head: 'With the KL penalty', proxy: (t: number) => 0.75 * (1 - Math.exp(-3 * t)), real: (t: number) => 0.68 * (1 - Math.exp(-3 * t)), note: 'stays where the RM is trustworthy' },
  ]
  const draw = io(p, 0.12, 0.62)
  return (
    <g>
      <SceneHead p={p} kicker="Step 3" title="Why the KL penalty: the RM is only a proxy" />
      {panels.map((pn, k) => {
        const y0 = 150, yb = y0 + H
        const line = (f: (t: number) => number) => 'M' + Array.from({ length: 61 }, (_, i) => { const t = i / 60; return `${pn.x + t * W},${yb - f(t) * (H - 20)}` }).join(' L')
        return (
          <In key={k} t={io(p, 0.04 + k * 0.3, 0.12 + k * 0.3)}>
            <Txt x={pn.x} y={124} size={19} weight={650} tone={k === 0 ? 'd' : 'c'}>{pn.head}</Txt>
            <line x1={pn.x} y1={yb} x2={pn.x + W} y2={yb} stroke={col('rule')} strokeWidth={1.5} />
            <line x1={pn.x} y1={yb} x2={pn.x} y2={y0} stroke={col('rule')} strokeWidth={1.5} />
            <Txt x={pn.x + W} y={yb + 18} size={13} anchor="end" mono tone="muted">optimisation steps →</Txt>
            <Path d={line(pn.proxy)} draw={k === 0 ? draw : io(p, 0.42, 0.75)} tone="accent" width={3} />
            <Path d={line(pn.real)} draw={k === 0 ? draw : io(p, 0.42, 0.75)} tone="b" width={3} />
            <Txt x={pn.x} y={yb + 48} size={16} tone="muted">{pn.note}</Txt>
          </In>
        )
      })}
      <In t={io(p, 0.2, 0.3)}>
        <Txt x={548} y={164} size={14} mono tone="accent">— RM score (proxy)</Txt>
        <Txt x={548} y={186} size={14} mono tone="b">— what people think</Txt>
      </In>
      <In t={io(p, 0.78, 0.88)}>
        <Txt x={480} y={460} size={17} anchor="middle" mono>reward = r(x, y) − β · log( π_RL(y | x) / π_SFT(y | x) )</Txt>
      </In>
      <In t={io(p, 0.86, 0.96)}><Txt x={480} y={505} size={18} anchor="middle" tone="muted">Curves are illustrative. The penalty charges the policy for every token it drifts from SFT.</Txt></In>
    </g>
  )
}

function Objective({ p }: Frame) {
  const terms = [
    { f: 'r_θ(x, y)', s: 'reward model score', tone: 'accent' as const },
    { f: '− β · log(π_RL / π_SFT)', s: 'KL penalty, β = 0.02', tone: 'b' as const },
    { f: '+ γ · log π_RL(x_pre)', s: 'pre-training term, γ = 27.8', tone: 'c' as const },
  ]
  const rows = [
    ['SQuADv2', 'worse', 'still behind'],
    ['DROP', 'worse', 'still behind'],
    ['HellaSwag', 'worse', 'beats GPT-3'],
    ['WMT15 Fr→En', 'worse', 'still behind'],
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Step 3, PPO-ptx" title="The full objective, and the alignment tax" />
      {terms.map((tm, i) => (
        <In key={i} t={io(p, 0.04 + i * 0.1, 0.14 + i * 0.1)}>
          <Box x={48 + i * 292} y={100} w={276} h={84} tone={tm.tone} fill={0.12} />
          <Txt x={186 + i * 292} y={132} size={19} anchor="middle" mono weight={600}>{tm.f}</Txt>
          <Txt x={186 + i * 292} y={164} size={15} anchor="middle" tone="muted">{tm.s}</Txt>
        </In>
      ))}
      <In t={io(p, 0.32, 0.4)}><Txt x={48} y={206} size={15} tone="muted">First two terms averaged over RL prompts; the third over GPT-3 pre-training text. γ = 0 is plain "PPO".</Txt></In>
      <In t={io(p, 0.42, 0.5)}>
        <Txt x={48} y={246} size={17} weight={600}>Public NLP datasets, compared with GPT-3</Txt>
        <Txt x={300} y={280} size={15} anchor="middle" mono tone="muted">PPO</Txt>
        <Txt x={470} y={280} size={15} anchor="middle" mono tone="muted">PPO-ptx</Txt>
      </In>
      {rows.map((r, i) => (
        <In key={r[0]} t={stagger(p, i, 4, 0.48, 0.72, 0.4)}>
          <Txt x={48} y={312 + i * 36} size={17}>{r[0]}</Txt>
          <Token x={250} y={296 + i * 36} w={100} h={30} size={14} text={r[1]} tone="d" />
          <Token x={405} y={296 + i * 36} w={130} h={30} size={14} text={r[2]} tone={r[2] === 'beats GPT-3' ? 'c' : 'a'} />
        </In>
      ))}
      <In t={io(p, 0.7, 0.82)} dx={16} dy={0}>
        <Card x={580} y={240} w={332} h={210} tone="c" head="PPO-ptx fixes most of it">Mixing in pre-training gradients shrinks every regression without hurting labeller preference. Raising β instead costs reward and never fully recovers DROP or SQuAD.</Card>
      </In>
      <In t={io(p, 0.86, 0.96)}><Txt x={480} y={505} size={18} anchor="middle" tone="muted">The "alignment tax": capability lost by aligning. A cheap fix makes RLHF easier to adopt.</Txt></In>
    </g>
  )
}

function Preference({ p }: Frame) {
  const t = io(p, 0.28, 0.55)
  return (
    <g>
      <SceneHead p={p} kicker="Results" title="1.3B InstructGPT beats 175B GPT-3" />
      <In t={io(p, 0.04, 0.16)}>
        <Box x={48} y={98} w={864} h={64} tone="accent" fill={0.12} />
        <Txt x={480} y={130} size={20} anchor="middle">Labellers prefer the <tspan fontWeight={650}>1.3B</tspan> InstructGPT to the <tspan fontWeight={650}>175B</tspan> GPT-3: over 100× fewer parameters.</Txt>
      </In>
      <In t={io(p, 0.2, 0.28)}><Txt x={48} y={196} size={16} tone="muted">Win rate against the 175B SFT model (175B models)</Txt></In>
      <Bars x={28} y={212} w={560} max={100} t={t} row={46} labelW={200} fmt={v => v.toFixed(1) + '%'}
        data={[{ label: 'InstructGPT', value: 73.4, tone: 'accent' }, { label: 'FLAN fine-tune', value: 29.8, tone: 'muted' }, { label: 'T0++ fine-tune', value: 26.8, tone: 'muted' }]} />
      <In t={io(p, 0.5, 0.58)}><Txt x={48} y={370} size={14} tone="muted" mono>±2% · FLAN and T0 trained on ~1M public NLP examples each</Txt></In>
      <In t={io(p, 0.54, 0.62)}><Txt x={776} y={190} size={16} anchor="middle" tone="muted">175B InstructGPT preferred…</Txt></In>
      {[
        ['85 ± 3%', 'vs GPT-3 175B'],
        ['71 ± 4%', 'vs few-shot GPT-3 175B'],
        ['78% / 79%', 'vs FLAN / T0 175B'],
      ].map(([v, s], i) => (
        <In key={v} t={io(p, 0.56 + i * 0.08, 0.66 + i * 0.08)} dx={16} dy={0}>
          <Box x={640} y={206 + i * 88} w={272} h={78} tone={i === 0 ? 'accent' : 'b'} fill={0.1} />
          <Txt x={776} y={233 + i * 88} size={28} anchor="middle" mono weight={650} tone={i === 0 ? 'accent' : 'b'}>{v}</Txt>
          <Txt x={776} y={264 + i * 88} size={15} anchor="middle" tone="muted">{s}</Txt>
        </In>
      ))}
      <In t={io(p, 0.6, 0.7)}><Txt x={48} y={410} size={16} tone="muted">Held-out labellers, who wrote no training data,</Txt><Txt x={48} y={434} size={16} tone="muted">prefer InstructGPT at about the same rate.</Txt></In>
      <In t={io(p, 0.86, 0.96)}><Txt x={480} y={505} size={18} anchor="middle" tone="muted">The size of the model mattered less than what it was fine-tuned on.</Txt></In>
    </g>
  )
}

function Safety({ p }: Frame) {
  const hb = io(p, 0.1, 0.35)
  return (
    <g>
      <SceneHead p={p} kicker="Results" title="More truthful, a bit less toxic, not less biased" />
      <In t={io(p, 0.04, 0.12)}>
        <Box x={48} y={100} w={420} h={180} tone="c" fill={0.07} />
        <Txt x={66} y={128} size={19} weight={650} tone="c">Hallucination, closed-domain tasks</Txt>
        <Txt x={66} y={176} size={17} tone="muted">GPT-3</Txt>
        <Txt x={66} y={226} size={17} tone="muted">InstructGPT</Txt>
        <rect x={180} y={162} width={41 * 5 * hb} height={28} rx={4} fill={col('d')} fillOpacity={0.85} />
        <rect x={180} y={212} width={21 * 5 * hb} height={28} rx={4} fill={col('c')} fillOpacity={0.85} />
        <Txt x={190 + 41 * 5 * hb} y={176} size={17} mono>{Math.round(41 * hb)}%</Txt>
        <Txt x={190 + 21 * 5 * hb} y={226} size={17} mono>{Math.round(21 * hb)}%</Txt>
        <Txt x={66} y={262} size={14} tone="muted">summaries and QA that must stick to the input</Txt>
      </In>
      <In t={io(p, 0.28, 0.4)}>
        <Card x={492} y={100} w={420} h={180} tone="b" head="TruthfulQA: about 2×">Truthful and informative answers about twice as often as GPT-3, without being told to tell the truth.</Card>
      </In>
      <In t={io(p, 0.46, 0.58)}>
        <Card x={48} y={296} w={420} h={170} tone="a" head="Toxicity: ~25% fewer, if asked">RealToxicityPrompts with a "be respectful" instruction. Without it, no advantage. Asked to be toxic, it is more toxic than GPT-3.</Card>
      </In>
      <In t={io(p, 0.62, 0.74)}>
        <Card x={492} y={296} w={420} h={170} tone="d" head="Bias: no improvement">Winogender and CrowS-Pairs show no significant gain. Told to be respectful, it is even more certain, so scores look more biased.</Card>
      </In>
      <In t={io(p, 0.86, 0.96)}><Txt x={480} y={505} size={18} anchor="middle" tone="muted">It does what it is told, more reliably. That is a gain in honesty, and a risk.</Txt></In>
    </g>
  )
}

function Limits({ p }: Frame) {
  const cards: [string, Tone, ReactNode][] = [
    ['Follows harmful instructions', 'd', 'The paper calls this perhaps its biggest limitation. Training put helpfulness first; asked to be maximally biased, it is more toxic than GPT-3.'],
    ['Still makes simple mistakes', 'a', <>Goes along with false premises (“Why is it important to eat socks after meditating?”), over-hedges simple questions, and struggles with several constraints at once.</>],
    ['Aligned to whom?', 'b', 'About 40 labellers, mostly English-speaking, in the US or Southeast Asia, the researchers who wrote their instructions, and API customers. Most comparisons were labelled once.'],
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Limits" title="Neither fully aligned nor fully safe" />
      {cards.map(([h, tone, body], i) => (
        <In key={h} t={stagger(p, i, 3, 0.05, 0.6, 0.4)}>
          <Card x={48 + i * 292} y={110} w={276} h={290} tone={tone} head={h} size={18} headSize={17}>{body}</Card>
        </In>
      ))}
      <In t={io(p, 0.86, 0.96)}><Txt x={480} y={460} size={18} anchor="middle" tone="muted">The method aligns a model to a specific group of people, not to "human values" in general.</Txt></In>
    </g>
  )
}

function Takeaways({ p }: Frame) {
  const cards: [string, string][] = [
    ['Base vs instruct', 'Base models continue text. Instruct models are SFT + preference-tuned. Build apps on the instruct one.'],
    ['Data beats size', 'About 13k demos and 33k ranked prompts beat 100× the parameters, for 60 petaflop/s-days of training vs 3,640 for GPT-3.'],
    ['The KL leash', 'Optimise a proxy metric, but pay for drifting from a known-good baseline. The pattern reaches well beyond LLMs.'],
    ['Later work', 'ChatGPT used this recipe. DPO (2023) trains on the same preference pairs with no RM and no PPO. TRL implements SFT, RM, PPO and DPO.'],
  ]
  const tones = ['accent', 'b', 'c', 'd'] as const
  return (
    <g>
      <SceneHead p={p} kicker="What it means for you" title="Four things to remember" />
      {cards.map(([h, b], i) => (
        <In key={h} t={stagger(p, i, 4, 0.05, 0.6, 0.4)}>
          <Card x={60 + (i % 2) * 430} y={108 + Math.floor(i / 2) * 186} w={410} h={172} tone={tones[i]} head={h} size={18}>{b}</Card>
        </In>
      ))}
      <In t={io(p, 0.75, 0.9)}><Txt x={480} y={510} size={18} anchor="middle" tone="muted">Next in the series: chain-of-thought prompting.</Txt></In>
    </g>
  )
}

// ---------- module ----------

const scenes: Scene[] = [
  { title: 'Title', View: Intro, ms: 6500, say: 'Training language models to follow instructions with human feedback, from OpenAI in 2022. This is InstructGPT, the three-step recipe that turned GPT-3 into an assistant, and the direct ancestor of ChatGPT.' },
  { title: 'Misaligned', View: Misaligned, say: 'GPT-3 was trained to predict the next word on web pages. Ask it to explain the moon landing to a six year old and it may just write more homework questions. The paper calls this misaligned: the model makes things up, can be toxic, and ignores what the user asked.' },
  { title: 'Three steps', View: Pipeline, say: 'The fix has three steps. First, labellers write good answers and GPT-3 is fine-tuned on them. Second, labellers rank several model outputs and a reward model learns those rankings. Third, the model is optimised against the reward model with reinforcement learning.' },
  { title: 'The data', View: Data, say: 'The prompts came mostly from real users of the OpenAI API. Almost half were generation tasks, and classification and question answering were only about eighteen percent. About forty contractors wrote and ranked the answers, and even they agreed with each other only about seventy three percent of the time.' },
  { title: 'Step 1: SFT', View: SFT, say: 'Step one is supervised fine-tuning. For about thirteen thousand prompts, a labeller writes the answer they would want, and GPT-3 is trained on those answers with the normal next-token loss. The authors trained for sixteen epochs even though validation loss overfit after one, because human ratings kept improving.' },
  { title: 'Step 2: rankings', View: Rankings, say: 'Step two collects comparisons. The model writes between four and nine answers to the same prompt, and a labeller ranks them. Every pair in the ranking becomes a training example, so four answers give six pairs and nine give thirty six. All pairs from one prompt are trained together to avoid overfitting.' },
  { title: 'Step 2: reward model', View: RewardLoss, say: 'A six billion parameter reward model reads a prompt and an answer and outputs one number. The loss takes the gap between the winner\'s score and the loser\'s, squashes it with a sigmoid, and takes minus the log. Training pushes the winner up and the loser down until the gap matches the labeller.' },
  { title: 'Step 3: PPO', View: PPOLoop, say: 'Step three is reinforcement learning with PPO. The policy starts as the SFT model, gets a prompt from the API, and writes a response. The reward model scores it, a penalty for drifting from the frozen SFT model is subtracted, and PPO updates the policy. About thirty one thousand prompts are used.' },
  { title: 'The KL leash', View: Leash, say: 'Why the penalty? The reward model is only a proxy for people. Optimise it with no limit and the policy finds outputs the reward model over-rates. The per-token KL penalty keeps the policy close to the SFT model, where the reward model\'s judgement can be trusted. These curves are illustrative.' },
  { title: 'PPO-ptx', View: Objective, say: 'Here is the full objective: the reward, minus beta times the KL term, plus gamma times the log likelihood of ordinary pre-training text. Plain PPO got worse than GPT-3 on datasets like SQuAD and DROP. Mixing in pre-training gradients, called PPO-ptx, fixed most of this alignment tax without hurting human preference.' },
  { title: 'Preference results', View: Preference, say: 'The headline result: labellers preferred the 1.3 billion parameter InstructGPT to the 175 billion parameter GPT-3. At full size, InstructGPT won 85 percent of comparisons with GPT-3, and 71 percent against a carefully prompted GPT-3. Models fine-tuned on public NLP datasets, FLAN and T0, did much worse.' },
  { title: 'Truth, toxicity, bias', View: Safety, say: 'On closed-domain tasks it made things up 21 percent of the time, against 41 for GPT-3. On TruthfulQA it was truthful and informative about twice as often. Asked to be respectful, it produced about 25 percent fewer toxic outputs. Bias did not improve.' },
  { title: 'Limits', View: Limits, say: 'The authors are clear about the limits. The model still follows harmful instructions, which they call perhaps the biggest limitation. It accepts false premises and over-hedges. And it is aligned to about forty labellers, the researchers and API customers, not to everyone.' },
  { title: 'Takeaways', View: Takeaways, say: 'Four things to keep. Build on instruct models, not base models. A small amount of good human data beat a hundred times the parameters. The KL penalty is a pattern worth reusing. And later work like DPO trains on the same preference pairs without the reward model and PPO.' },
]

export const deck = { title: 'InstructGPT', subtitle: 'RLHF in three steps, scene by scene', scenes }

export const figures: PaperModule['figures'] = {
  'misalignment': { caption: 'A base model continues text; an instruct model does the task. Completions are illustrative; the prompt is from the paper\'s Figure 2.', ms: 7500, h: 540, View: Misaligned },
  'three-steps': { caption: 'The paper\'s Figure 2 as an animation: SFT on demonstrations, a reward model on rankings, then PPO against the reward model.', ms: 9000, h: 540, View: Pipeline },
  'prompt-data': { caption: 'Use-case mix of the API prompts (paper\'s Table 1) and who did the labelling.', ms: 7500, h: 540, View: Data },
  'sft': { caption: 'Step 1: fine-tune GPT-3 on answers written by labellers. The demonstration text is illustrative.', ms: 8000, h: 540, View: SFT },
  'rank-to-pairs': { caption: 'Step 2a: one ranking of K outputs becomes K-choose-2 winner/loser pairs. The ranking is illustrative.', ms: 8000, h: 540, View: Rankings },
  'reward-loss': { caption: 'Step 2b: the pairwise loss −log σ(r_w − r_l) falls as the reward model widens the gap. Reward values are illustrative.', ms: 8500, h: 540, View: RewardLoss },
  'ppo-loop': { caption: 'Step 3: the policy writes, the reward model scores, a KL penalty to the frozen SFT model is subtracted, PPO updates.', ms: 9000, h: 540, View: PPOLoop },
  'kl-leash': { caption: 'Illustrative: without the KL penalty the policy chases the proxy reward; with it, the policy stays where the reward model is reliable.', ms: 8000, h: 540, View: Leash },
  'objective-ptx': { caption: 'The full RL objective (Equation 2) and what the pre-training term does to the alignment tax.', ms: 8500, h: 540, View: Objective },
  'preference-results': { caption: 'Human preference results, all numbers from the paper.', ms: 8000, h: 540, View: Preference },
  'truth-toxicity-bias': { caption: 'Truthfulness, toxicity and bias, numbers from the paper.', ms: 8000, h: 540, View: Safety },
  'limits': { caption: 'What the authors say InstructGPT still gets wrong.', ms: 7000, h: 540, View: Limits },
}
