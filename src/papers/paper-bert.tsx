// Animated explainer for "BERT: Pre-training of Deep Bidirectional Transformers for Language
// Understanding" (Devlin, Chang, Lee, Toutanova, NAACL 2019). Part 3 of the paper series.
// Helpers live in src/components/paper/kit.tsx; docs/paper-explainers.md explains the format.
// Every number on screen is from the paper (arXiv 1810.04805v2). Made-up examples say so.
import {
  Arrow, Bars, Box, In, Path, SceneHead, TitleCard, Token, Txt,
  io, lerp, seg, stagger, tokenRow,
  type Frame, type PaperModule, type Scene, type Tone,
} from '../components/paper/kit'

// ---------- small local helpers ----------

/** A small labelled node (a Transformer or LSTM cell) for the architecture sketches. */
function Node({ x, y, label, tone, o = 1, w = 50, h = 30 }: { x: number; y: number; label: string; tone: Tone; o?: number; w?: number; h?: number }) {
  return <Box x={x - w / 2} y={y - h / 2} w={w} h={h} label={label} tone={tone} size={13} mono r={6} o={o} fill={0.14} />
}

/** A plain line between two points, drawn from the first to the second as t goes 0 -> 1. */
function Edge({ x1, y1, x2, y2, t, tone = 'rule', width = 1.3, o = 1 }: { x1: number; y1: number; x2: number; y2: number; t: number; tone?: Tone; width?: number; o?: number }) {
  if (t <= 0) return null
  return <line x1={x1} y1={y1} x2={lerp(x1, x2, t)} y2={lerp(y1, y2, t)} stroke={`var(--pv-${tone})`} strokeWidth={width} opacity={o} />
}

// ---------- scenes ----------

function Intro({ p }: Frame) {
  // a row of tokens behind the title, one of them masked
  const words = ['the', 'man', 'went', 'to', 'the', '[MASK]', 'to', 'buy', 'milk']
  const row = tokenRow(words, 480, 16, 10)
  const flip = io(p, 0.45, 0.65)
  return (
    <g>
      {words.map((w, i) => (
        <In key={i} t={stagger(p, i, words.length, 0.05, 0.45, 0.4)}>
          <Token x={row[i][0]} y={440} w={row[i][1]} text={i === 5 && flip > 0.5 ? 'store' : w} size={16}
            tone={i === 5 ? 'accent' : 'muted'} fill={i === 5 ? 0.18 : 0.05} />
        </In>
      ))}
      {[0, 1, 2, 3, 4, 6, 7, 8].map(j => {
        const cx = row[j][0] + row[j][1] / 2, tx = row[5][0] + row[5][1] / 2
        return <Path key={j} d={`M${cx},436 Q${(cx + tx) / 2},${396 - Math.abs(j - 5) * 6} ${tx},436`} draw={io(p, 0.3, 0.55)} tone="accent" width={1.3} o={0.45} />
      })}
      <TitleCard p={p} kicker="Devlin, Chang, Lee, Toutanova · Google AI Language · NAACL 2019" title="BERT"
        lines={['Hide a word. Guess it from both sides.', 'Pre-train once, fine-tune for every task.']} />
    </g>
  )
}

function Directions({ p }: Frame) {
  const yE = 430, y1 = 345, y2 = 260, yT = 178
  const xs = (cx: number) => [0, 1, 2, 3].map(k => cx + (k - 1.5) * 62)
  const panels = [
    { cx: 170, name: 'OpenAI GPT', tone: 'b' as const, note: 'left context only' },
    { cx: 480, name: 'ELMo', tone: 'c' as const, note: 'two one-way LSTMs, joined at the top' },
    { cx: 790, name: 'BERT', tone: 'accent' as const, note: 'both sides, in every layer' },
  ]
  const tp = (i: number) => io(p, 0.05 + i * 0.25, 0.2 + i * 0.25)
  const te = (i: number) => io(p, 0.12 + i * 0.25, 0.3 + i * 0.25)
  return (
    <g>
      <SceneHead p={p} kicker="The problem" title="Which context can each word see?" />
      {panels.map((pn, i) => {
        const X = xs(pn.cx)
        const t = tp(i), e = te(i)
        return (
          <In key={pn.name} t={t}>
            <Txt x={pn.cx} y={128} size={20} anchor="middle" weight={650} tone={pn.tone}>{pn.name}</Txt>
            {/* edges */}
            {i === 0 && [y1, y2].map((yy, L) => X.map((xi, a) => X.map((xj, b) => b <= a && (
              <Edge key={`${L}-${a}-${b}`} x1={xj} y1={(L === 0 ? yE : y1) - 15} x2={xi} y2={yy + 15} t={e} tone="b" o={0.7} />
            ))))}
            {i === 2 && [y1, y2].map((yy, L) => X.map((xi, a) => X.map((xj, b) => (
              <Edge key={`${L}-${a}-${b}`} x1={xj} y1={(L === 0 ? yE : y1) - 15} x2={xi} y2={yy + 15} t={e} tone="accent" o={0.6} />
            ))))}
            {i === 1 && X.map((xi, a) => (
              <g key={a}>
                <Edge x1={xi} y1={yE - 15} x2={xi} y2={y1 + 15} t={e} tone="c" o={0.7} />
                <Edge x1={xi} y1={y1 - 15} x2={xi} y2={y2 + 15} t={e} tone="c" o={0.4} />
                <Edge x1={xi} y1={y2 - 15} x2={xi} y2={yT + 15} t={e} tone="c" o={0.7} />
                {a < 3 && <Arrow x1={xi + 25} y1={y1} x2={X[a + 1] - 25} y2={y1} draw={e} tone="c" width={1.5} />}
                {a > 0 && <Arrow x1={xi - 25} y1={y2} x2={X[a - 1] + 25} y2={y2} draw={e} tone="c" width={1.5} />}
              </g>
            ))}
            {/* nodes */}
            {X.map((x, k) => (
              <g key={k}>
                <Node x={x} y={yE} label={`E${k + 1}`} tone="muted" />
                <Node x={x} y={y1} label={i === 1 ? 'LSTM' : 'Trm'} tone={pn.tone} />
                <Node x={x} y={y2} label={i === 1 ? 'LSTM' : 'Trm'} tone={pn.tone} />
                <Node x={x} y={yT} label={`T${k + 1}`} tone="ink" />
              </g>
            ))}
            <In t={e}><Txt x={pn.cx} y={470} size={15} anchor="middle" tone="muted">{pn.note}</Txt></In>
          </In>
        )
      })}
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">Only BERT conditions every layer on left and right context (the paper's Figure 3).</Txt></In>
    </g>
  )
}

function SeeItself({ p }: Frame) {
  const words = ['my', 'dog', 'is', 'hairy']
  const xs = [190, 320, 450, 580]
  const yE = 420, y1 = 320, y2 = 220, yO = 130
  const all = io(p, 0.05, 0.25)
  const leak = io(p, 0.3, 0.55)
  const fix = io(p, 0.62, 0.75)
  return (
    <g>
      <SceneHead p={p} kicker="The problem" title="Plain bidirectional LM: each word sees itself" />
      {/* all-to-all attention in two layers */}
      {[0, 1].map(L => xs.map((xi, a) => xs.map((xj, b) => (
        <Edge key={`${L}-${a}-${b}`} x1={xj} y1={(L === 0 ? yE : y1) - 18} x2={xi} y2={(L === 0 ? y1 : y2) + 15} t={all} tone="rule" o={0.8} />
      ))))}
      {/* the leak path: hairy -> layer 1 at hairy -> layer 2 at "is" -> prediction */}
      <Path d={`M${xs[3]},${yE - 18} L${xs[3]},${y1 + 15} M${xs[3]},${y1 - 15} L${xs[2]},${y2 + 15} M${xs[2]},${y2 - 15} L${xs[2]},${yO + 18}`}
        draw={leak} tone="d" width={4} o={1 - fix} />
      {fix > 0 && <Path d={`M${xs[3]},${yE - 18} L${xs[3]},${y1 + 15} M${xs[3]},${y1 - 15} L${xs[3]},${y2 + 15} M${xs[3]},${y2 - 15} L${xs[3]},${yO + 18}`} draw={1} tone="accent" width={2} o={fix} dashed />}
      {words.map((w, k) => (
        <g key={k}>
          <Token x={xs[k] - 40} y={yE - 18} w={80} h={36} text={k === 3 && fix > 0.5 ? '[MASK]' : w} size={16}
            tone={k === 3 ? (fix > 0.5 ? 'accent' : 'd') : 'ink'} fill={k === 3 ? 0.2 : 0.06} />
          <Node x={xs[k]} y={y1} label="Trm" tone="b" />
          <Node x={xs[k]} y={y2} label="Trm" tone="b" />
        </g>
      ))}
      <Txt x={90} y={y1} size={14} mono tone="muted" anchor="end">layer 1</Txt>
      <Txt x={90} y={y2} size={14} mono tone="muted" anchor="end">layer 2</Txt>
      {/* phase 1: predict the next word from position "is" */}
      <In t={io(p, 0.25, 0.35) * (1 - fix)}>
        <Box x={xs[2] - 95} y={yO - 18} w={190} h={36} label='next word after "is"?' tone="d" size={15} />
      </In>
      <In t={io(p, 0.5, 0.6) * (1 - fix)}>
        <Txt x={680} y={190} size={17} tone="d">The answer "hairy" flows up</Txt>
        <Txt x={680} y={216} size={17} tone="d">through layer 1 into "is".</Txt>
        <Txt x={680} y={250} size={17} tone="d">Prediction is trivial.</Txt>
      </In>
      {/* phase 2: mask it and predict it in place */}
      <In t={fix}>
        <Box x={xs[3] - 95} y={yO - 18} w={190} h={36} label="which word was here?" tone="accent" size={15} />
        <Txt x={680} y={190} size={17} tone="accent">Replace it with [MASK].</Txt>
        <Txt x={680} y={216} size={17} tone="accent">The answer is no longer in</Txt>
        <Txt x={680} y={242} size={17} tone="accent">the input, so nothing leaks.</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={505} size={18} anchor="middle" tone="muted">That is the "masked LM", inspired by the Cloze test (Taylor, 1953).</Txt></In>
    </g>
  )
}

const MLM_WORDS = ['[CLS]', 'the', 'man', 'went', 'to', 'the', 'store', 'to', 'buy', 'a', 'gallon', 'of', 'milk', '[SEP]']
const MLM_PICK = [6, 10]
const MLM_PRED: Record<number, [string, number][]> = {
  6: [['store', 0.62], ['shop', 0.21], ['market', 0.09]],
  10: [['gallon', 0.55], ['bottle', 0.24], ['carton', 0.12]],
}

function MaskedLM({ p }: Frame) {
  const row = tokenRow(MLM_WORDS, 480, 15, 6)
  const cx = (i: number) => row[i][0] + row[i][1] / 2
  const pick = io(p, 0.18, 0.28)
  const masked = p > 0.36
  const enc = io(p, 0.4, 0.52)
  const out = io(p, 0.55, 0.75)
  return (
    <g>
      <SceneHead p={p} kicker="Pre-training task 1" title="Masked LM: hide 15% of tokens, predict them" />
      {MLM_WORDS.map((w, i) => {
        const chosen = MLM_PICK.includes(i)
        return (
          <In key={i} t={stagger(p, i, MLM_WORDS.length, 0.02, 0.16, 0.4)}>
            <Token x={row[i][0]} y={118} w={row[i][1]} h={36} size={15}
              text={chosen && masked ? '[MASK]' : w}
              tone={chosen && pick > 0 ? 'accent' : 'ink'} fill={chosen && pick > 0 ? 0.25 : 0.06} />
          </In>
        )
      })}
      <In t={pick}><Txt x={480} y={176} size={15} anchor="middle" tone="accent">2 of 12 words picked at random (about 15%, this pick is illustrative)</Txt></In>
      {/* the encoder */}
      {MLM_WORDS.map((_, i) => <Arrow key={i} x1={cx(i)} y1={196} x2={cx(i)} y2={222} draw={enc} tone="rule" width={1.2} head={false} />)}
      <In t={enc}><Box x={row[0][0]} y={224} w={row[13][0] + row[13][1] - row[0][0]} h={48} label="BERT: every token attends to every token, both directions" tone="b" size={16} fill={0.12} /></In>
      {/* predictions at the masked positions only */}
      {MLM_PICK.map((i, n) => {
        const mid = (cx(MLM_PICK[0]) + cx(MLM_PICK[1])) / 2
        const x = n === 0 ? mid - 236 : mid + 16
        return (
          <In key={i} t={out}>
            <Arrow x1={cx(i)} y1={274} x2={x + 110} y2={300} draw={1} tone="accent" />
            <Box x={x} y={304} w={220} h={136} tone="accent" fill={0.06} />
            <Txt x={x + 12} y={322} size={13} tone="muted" mono>softmax over the vocabulary</Txt>
            {MLM_PRED[i].map(([w, v], k) => (
              <g key={w}>
                <Txt x={x + 74} y={352 + k * 30} size={15} mono anchor="end" tone={k === 0 ? 'accent' : 'muted'}>{w}</Txt>
                <rect x={x + 82} y={342 + k * 30} width={v * 140 * out} height={18} rx={3} fill="var(--pv-accent)" fillOpacity={k === 0 ? 0.85 : 0.35} />
                <Txt x={x + 88 + v * 140 * out} y={352 + k * 30} size={13} mono>{v.toFixed(2)}</Txt>
              </g>
            ))}
          </In>
        )
      })}
      <In t={io(p, 0.75, 0.85)}>
        <Txt x={480} y={462} size={16} anchor="middle" tone="muted">Loss only at the chosen positions. The other 85% of tokens give no loss.</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={505} size={17} anchor="middle" tone="muted">Probabilities are made up. The 15% rate and the 30,000 WordPiece vocabulary are the paper's.</Txt></In>
    </g>
  )
}

function Split({ p }: Frame) {
  const rows = [
    { pct: '80%', words: ['my', 'dog', 'is', '[MASK]'], tone: 'accent' as const, why: ['the main signal:', 'fill in the blank'] },
    { pct: '10%', words: ['my', 'dog', 'is', 'apple'], tone: 'd' as const, why: ['a random word: the model', "can't trust any input token"] },
    { pct: '10%', words: ['my', 'dog', 'is', 'hairy'], tone: 'c' as const, why: ['unchanged: pulls it toward', 'the word actually seen'] },
  ]
  const src = tokenRow(['my', 'dog', 'is', 'hairy'], 170, 16, 6)
  const bar = io(p, 0.62, 0.78)
  const segs = [
    { w: 85, tone: 'rule' as const, label: '85% not chosen' },
    { w: 12, tone: 'accent' as const, label: '12% [MASK]' },
    { w: 1.5, tone: 'd' as const, label: '1.5% random' },
    { w: 1.5, tone: 'c' as const, label: '1.5% unchanged' },
  ]
  let acc = 0
  return (
    <g>
      <SceneHead p={p} kicker="Pre-training task 1" title="The 80 / 10 / 10 rule for a chosen token" />
      <In t={io(p, 0.03, 0.12)}>
        {src.map(([x, w], i) => <Token key={i} x={x} y={182} w={w} h={36} size={16} text={['my', 'dog', 'is', 'hairy'][i]} tone={i === 3 ? 'accent' : 'ink'} fill={i === 3 ? 0.22 : 0.06} />)}
        <Txt x={170} y={240} size={14} anchor="middle" tone="muted">"hairy" was chosen (paper's example)</Txt>
      </In>
      {rows.map((r, i) => {
        const y = 118 + i * 86
        const t = io(p, 0.14 + i * 0.14, 0.26 + i * 0.14)
        const tr = tokenRow(r.words, 0, 16, 6)
        const off = 430 - tr[0][0]
        return (
          <g key={i}>
            <Path d={`M300,200 C350,200 340,${y + 18} 384,${y + 18}`} draw={t} tone={r.tone} width={2} />
            <In t={t} dx={-14} dy={0}>
              <Txt x={392} y={y + 18} size={20} weight={650} tone={r.tone} mono>{r.pct}</Txt>
              {tr.map(([x, w], k) => <Token key={k} x={x + off + 18} y={y} w={w} h={36} size={16} text={r.words[k]} tone={k === 3 ? r.tone : 'ink'} fill={k === 3 ? 0.22 : 0.06} />)}
              <Txt x={712} y={y + 8} size={14} tone="muted">{r.why[0]}</Txt>
              <Txt x={712} y={y + 30} size={14} tone="muted">{r.why[1]}</Txt>
            </In>
          </g>
        )
      })}
      <In t={io(p, 0.6, 0.68)}><Txt x={60} y={382} size={15} tone="ink">Across all tokens in a batch:</Txt></In>
      {segs.map((s, i) => {
        const x = 60 + acc * 8.4
        acc += s.w
        return (
          <g key={i}>
            <rect x={x} y={398} width={Math.max(0, s.w * 8.4 * bar)} height={26} fill={`var(--pv-${s.tone})`} fillOpacity={i === 0 ? 0.5 : 0.9} />
            <In t={io(p, 0.72 + i * 0.03, 0.8 + i * 0.03)}><Txt x={60 + i * 215} y={446} size={14} mono tone={s.tone === 'rule' ? 'muted' : s.tone}>■ {s.label}</Txt></In>
          </g>
        )
      })}
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={500} size={17} anchor="middle" tone="muted">Why: [MASK] never appears at fine-tuning time, so the model must not rely on seeing it.</Txt></In>
    </g>
  )
}

const NSP_EX = [
  { a: ['[CLS]', 'the', 'man', 'went', 'to', '[MASK]', 'store', '[SEP]'], b: ['he', 'bought', 'a', 'gallon', '[MASK]', 'milk', '[SEP]'], label: 'IsNext', sub: 'B really follows A', tone: 'c' as const },
  { a: ['[CLS]', 'the', 'man', '[MASK]', 'to', 'the', 'store', '[SEP]'], b: ['penguin', '[MASK]', 'are', 'flight', '##less', 'birds', '[SEP]'], label: 'NotNext', sub: 'B is a random sentence', tone: 'd' as const },
]

function NSP({ p }: Frame) {
  return (
    <g>
      <SceneHead p={p} kicker="Pre-training task 2" title="Next sentence prediction: does B follow A?" />
      {NSP_EX.map((ex, e) => {
        const y = 118 + e * 150
        const ta = io(p, 0.05 + e * 0.3, 0.18 + e * 0.3)
        const tb = io(p, 0.12 + e * 0.3, 0.25 + e * 0.3)
        const tl = io(p, 0.22 + e * 0.3, 0.32 + e * 0.3)
        const ra = tokenRow(ex.a, 0, 15, 6), rb = tokenRow(ex.b, 0, 15, 6)
        const offA = 60 - ra[0][0], offB = 60 - rb[0][0]
        return (
          <g key={e}>
            <In t={ta}>
              {ex.a.map((w, i) => <Token key={i} x={ra[i][0] + offA} y={y} w={ra[i][1]} h={36} size={15} text={w} tone={i === 0 ? 'accent' : w === '[MASK]' ? 'muted' : 'b'} fill={0.12} />)}
            </In>
            <In t={tb}>
              {ex.b.map((w, i) => <Token key={i} x={rb[i][0] + offB} y={y + 46} w={rb[i][1]} h={36} size={15} text={w} tone={w === '[MASK]' ? 'muted' : 'c'} fill={0.12} />)}
              <Txt x={48} y={y + 18} size={14} mono tone="b" anchor="end">A</Txt>
              <Txt x={48} y={y + 64} size={14} mono tone="c" anchor="end">B</Txt>
            </In>
            <Arrow x1={615} y1={y + 41} x2={665} y2={y + 41} draw={tl} tone={ex.tone} />
            <In t={tl} dx={-12} dy={0}>
              <Box x={670} y={y + 6} w={250} h={72} label={ex.label} sub={ex.sub} tone={ex.tone} size={22} fill={0.15} />
            </In>
          </g>
        )
      })}
      <In t={io(p, 0.68, 0.8)}>
        <Txt x={60} y={420} size={17}>Half the pairs are real neighbours, half are random. The output C at [CLS]</Txt>
        <Txt x={60} y={446} size={17}>feeds a 2-way classifier. The final model gets 97 to 98% on this task.</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={505} size={17} anchor="middle" tone="muted">Both examples are from the paper's appendix. The idea: pre-train for pairs, as in QA and NLI.</Txt></In>
    </g>
  )
}

const INPUT = ['[CLS]', 'my', 'dog', 'is', 'cute', '[SEP]', 'he', 'likes', 'play', '##ing', '[SEP]']

function InputRep({ p }: Frame) {
  const cw = 64, gap = 6, x0 = 158
  const X = (i: number) => x0 + i * (cw + gap)
  const rows = [
    { name: 'Input', y: 108, tone: 'ink' as const, lab: (i: number) => INPUT[i] },
    { name: 'Token', y: 178, tone: 'a' as const, lab: (i: number) => `E${INPUT[i]}` },
    { name: '+ Segment', y: 238, tone: 'b' as const, lab: (i: number) => (i <= 5 ? 'E_A' : 'E_B') },
    { name: '+ Position', y: 298, tone: 'c' as const, lab: (i: number) => `E_${i}` },
  ]
  const sum = io(p, 0.62, 0.78)
  return (
    <g>
      <SceneHead p={p} kicker="Input" title="One sequence, three embeddings added together" />
      {rows.map((r, k) => {
        const t = io(p, 0.04 + k * 0.13, 0.16 + k * 0.13)
        return (
          <In key={r.name} t={t}>
            <Txt x={x0 - 14} y={r.y + 19} size={15} anchor="end" tone={k === 0 ? 'muted' : r.tone} mono>{r.name}</Txt>
            {INPUT.map((_, i) => (
              <Box key={i} x={X(i)} y={r.y} w={cw} h={38} label={r.lab(i)} size={13} mono r={6}
                tone={k === 0 ? (INPUT[i].startsWith('[') ? 'accent' : 'ink') : k === 2 ? (i <= 5 ? 'b' : 'd') : r.tone} fill={k === 0 ? 0.06 : 0.16} />
            ))}
          </In>
        )
      })}
      {INPUT.map((_, i) => <Arrow key={i} x1={X(i) + cw / 2} y1={342} x2={X(i) + cw / 2} y2={372} draw={sum} tone="accent" width={1.5} />)}
      <In t={sum}>
        <Txt x={x0 - 14} y={393} size={15} anchor="end" tone="accent" mono>= sum</Txt>
        {INPUT.map((_, i) => <Box key={i} x={X(i)} y={374} w={cw} h={38} tone="accent" fill={0.3} r={6} />)}
      </In>
      <In t={io(p, 0.76, 0.86)}>
        <Txt x={x0} y={440} size={15} tone="muted">One vector per token (768 numbers in BERT-Base) goes into layer 1.</Txt>
        <Txt x={x0} y={464} size={15} tone="muted">WordPiece, 30,000-token vocabulary: "playing" becomes play + ##ing.</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={510} size={17} anchor="middle" tone="muted">[CLS] opens every sequence. [SEP] ends each sentence. Segment A or B says which side a token is on.</Txt></In>
    </g>
  )
}

function Pretraining({ p }: Frame) {
  const t = io(p, 0.06, 0.3)
  const facts = [
    '1,000,000 steps, 256 sequences × 512 tokens each',
    'about 40 passes over the 3.3B-word corpus',
    'length 128 for 90% of steps, then 512',
    '4 days each: Base on 16 TPU chips, Large on 64',
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Pre-training" title="3.3 billion words, two model sizes" />
      <Txt x={60} y={118} size={16} tone="muted" o={t}>Words of unlabelled text (whole documents, not shuffled sentences)</Txt>
      <Bars x={40} y={136} w={500} t={t} row={48} labelW={190} max={2500}
        data={[{ label: 'BooksCorpus', value: 800, tone: 'b' }, { label: 'English Wikipedia', value: 2500, tone: 'c' }]}
        fmt={v => `${Math.round(v).toLocaleString('en-US')}M`} />
      {facts.map((f, i) => (
        <In key={i} t={io(p, 0.55 + i * 0.06, 0.65 + i * 0.06)}>
          <Txt x={60} y={290 + i * 40} size={17} mono tone="ink">· {f}</Txt>
        </In>
      ))}
      <In t={io(p, 0.3, 0.42)} dx={18} dy={0}>
        <Box x={640} y={110} w={280} h={130} tone="b" fill={0.1} />
        <Txt x={660} y={140} size={22} weight={650} tone="b">BERT-Base</Txt>
        <Txt x={660} y={176} size={16} mono>L=12 · H=768 · A=12</Txt>
        <Txt x={660} y={206} size={16} mono>110M parameters</Txt>
      </In>
      <In t={io(p, 0.4, 0.52)} dx={18} dy={0}>
        <Box x={640} y={256} w={280} h={130} tone="accent" fill={0.1} />
        <Txt x={660} y={286} size={22} weight={650} tone="accent">BERT-Large</Txt>
        <Txt x={660} y={322} size={16} mono>L=24 · H=1024 · A=16</Txt>
        <Txt x={660} y={352} size={16} mono>340M parameters</Txt>
      </In>
      <In t={io(p, 0.48, 0.58)}><Txt x={780} y={412} size={14} anchor="middle" tone="muted">L layers · H hidden size · A heads</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={505} size={17} anchor="middle" tone="muted">BERT-Base was sized to match OpenAI GPT, so the two could be compared fairly.</Txt></In>
    </g>
  )
}

type Chip = { t: string; tone: Tone; out?: string }
const TASKS: { title: string; ex: string; chips: Chip[]; outTone: Tone }[] = [
  {
    title: '(a) Sentence pair → class', ex: 'MNLI, QQP, QNLI, STS-B, MRPC, RTE, SWAG', outTone: 'accent',
    chips: [{ t: 'CLS', tone: 'accent', out: 'class' }, { t: 'A', tone: 'b' }, { t: 'A', tone: 'b' }, { t: 'SEP', tone: 'muted' }, { t: 'B', tone: 'c' }, { t: 'B', tone: 'c' }, { t: 'SEP', tone: 'muted' }],
  },
  {
    title: '(b) Single sentence → class', ex: 'SST-2 (sentiment), CoLA (grammar)', outTone: 'accent',
    chips: [{ t: 'CLS', tone: 'accent', out: 'class' }, { t: 'w', tone: 'b' }, { t: 'w', tone: 'b' }, { t: 'w', tone: 'b' }, { t: 'w', tone: 'b' }, { t: 'SEP', tone: 'muted' }],
  },
  {
    title: '(c) Question + paragraph → span', ex: 'SQuAD v1.1 and v2.0', outTone: 'd',
    chips: [{ t: 'CLS', tone: 'accent' }, { t: 'Q', tone: 'b' }, { t: 'Q', tone: 'b' }, { t: 'SEP', tone: 'muted' }, { t: 'P', tone: 'c', out: 'start' }, { t: 'P', tone: 'c' }, { t: 'P', tone: 'c', out: 'end' }, { t: 'P', tone: 'c' }, { t: 'SEP', tone: 'muted' }],
  },
  {
    title: '(d) Tag every token', ex: 'CoNLL-2003 named entities', outTone: 'd',
    chips: [{ t: 'CLS', tone: 'accent' }, { t: 'w', tone: 'b', out: 'O' }, { t: 'w', tone: 'b', out: 'PER' }, { t: 'w', tone: 'b', out: 'O' }, { t: 'w', tone: 'b', out: 'O' }, { t: 'w', tone: 'b', out: 'LOC' }, { t: 'SEP', tone: 'muted' }],
  },
]

function FineTune({ p }: Frame) {
  return (
    <g>
      <SceneHead p={p} kicker="Fine-tuning" title="Four task shapes, one pre-trained model" />
      {TASKS.map((task, k) => {
        const X = 50 + (k % 2) * 440, Y = 100 + Math.floor(k / 2) * 190
        const t = stagger(p, k, 4, 0.05, 0.65, 0.4)
        const ws = task.chips.map(c => (c.t.length > 1 ? 46 : 30))
        const xs: number[] = []
        ws.reduce((x, w) => { xs.push(x); return x + w + 4 }, X + 16)
        const right = xs[xs.length - 1] + ws[ws.length - 1]
        return (
          <In key={k} t={t}>
            <rect x={X} y={Y} width={420} height={176} rx={10} fill="none" stroke="var(--pv-rule)" />
            <Txt x={X + 16} y={Y + 22} size={17} weight={650}>{task.title}</Txt>
            <Txt x={X + 16} y={Y + 45} size={13} tone="muted">{task.ex}</Txt>
            <Box x={X + 16} y={Y + 104} w={right - X - 16} h={26} label="BERT" tone="b" size={14} r={5} fill={0.12} />
            {task.chips.map((c, i) => (
              <g key={i}>
                <Box x={xs[i]} y={Y + 138} w={ws[i]} h={26} label={c.t} tone={c.tone} size={13} mono r={5} fill={0.14} />
                {c.out && (
                  <g opacity={io(p, 0.6, 0.72)}>
                    <line x1={xs[i] + ws[i] / 2} y1={Y + 102} x2={xs[i] + ws[i] / 2} y2={Y + 86} stroke={`var(--pv-${task.outTone})`} strokeWidth={1.5} />
                    <Txt x={xs[i] + ws[i] / 2} y={Y + 74} size={13} anchor="middle" mono tone={task.outTone} weight={600}>{c.out}</Txt>
                  </g>
                )}
              </g>
            ))}
          </In>
        )
      })}
      <In t={io(p, 0.76, 0.88)}><Txt x={480} y={490} size={16} anchor="middle" tone="muted">New parameters: one K × H matrix for a class, or two vectors S and E for a span. All weights are fine-tuned.</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={518} size={17} anchor="middle" tone="accent">Every result in the paper: at most 1 hour on one Cloud TPU, from the same checkpoint.</Txt></In>
    </g>
  )
}

const QA = ['[CLS]', 'where', 'did', 'he', 'go', '[SEP]', 'he', 'went', 'to', 'the', 'store', '[SEP]']
const P0 = 6 // first paragraph token
const START = [0.04, 0.03, 0.08, 0.72, 0.11, 0.02]
const END = [0.01, 0.02, 0.03, 0.08, 0.84, 0.02]

function QASpan({ p }: Frame) {
  const row = tokenRow(QA, 480, 15, 6)
  const cx = (i: number) => row[i][0] + row[i][1] / 2
  const ts = io(p, 0.22, 0.45), te = io(p, 0.45, 0.66), ans = io(p, 0.7, 0.8)
  const H = 80
  return (
    <g>
      <SceneHead p={p} kicker="Fine-tuning" title="Question answering: point at the start and the end" />
      <In t={io(p, 0, 0.12)}><Txt x={480} y={112} size={20} anchor="middle" mono>Pᵢ = exp(S·Tᵢ) / Σⱼ exp(S·Tⱼ)</Txt></In>
      {QA.map((w, i) => (
        <In key={i} t={io(p, 0.04, 0.16)}>
          <Token x={row[i][0]} y={384} w={row[i][1]} h={36} size={15} text={w}
            tone={i < P0 && i > 0 ? 'b' : i >= P0 && i < QA.length - 1 ? 'c' : 'accent'} fill={i === 9 || i === 10 ? 0.12 + ans * 0.25 : 0.1} />
        </In>
      ))}
      <In t={io(p, 0.08, 0.18)}>
        <Txt x={(cx(1) + cx(4)) / 2} y={440} size={14} anchor="middle" tone="b">question (segment A)</Txt>
        <Txt x={(cx(6) + cx(10)) / 2} y={440} size={14} anchor="middle" tone="c">paragraph (segment B)</Txt>
      </In>
      <In t={ts}><Txt x={cx(P0) - 40} y={208} size={15} anchor="end" tone="b" mono>start: S·Tᵢ</Txt></In>
      <In t={te}><Txt x={cx(P0) - 40} y={318} size={15} anchor="end" tone="d" mono>end: E·Tᵢ</Txt></In>
      {START.map((v, k) => {
        const x = cx(P0 + k)
        return (
          <g key={k}>
            <rect x={x - 12} y={250 - v * H * ts} width={24} height={v * H * ts} rx={3} fill="var(--pv-b)" fillOpacity={0.85} />
            {ts > 0.7 && <Txt x={x} y={240 - v * H} size={13} anchor="middle" mono tone={v > 0.5 ? 'b' : 'muted'}>{v.toFixed(2)}</Txt>}
            <rect x={x - 12} y={360 - END[k] * H * te} width={24} height={END[k] * H * te} rx={3} fill="var(--pv-d)" fillOpacity={0.85} />
            {te > 0.7 && <Txt x={x} y={350 - END[k] * H} size={13} anchor="middle" mono tone={END[k] > 0.5 ? 'd' : 'muted'}>{END[k].toFixed(2)}</Txt>}
          </g>
        )
      })}
      <line x1={cx(P0) - 30} y1={250} x2={cx(QA.length - 2) + 30} y2={250} stroke="var(--pv-rule)" opacity={ts} />
      <line x1={cx(P0) - 30} y1={360} x2={cx(QA.length - 2) + 30} y2={360} stroke="var(--pv-rule)" opacity={te} />
      <In t={ans}>
        <Path d={`M${row[9][0]},454 L${row[9][0]},460 L${row[10][0] + row[10][1]},460 L${row[10][0] + row[10][1]},454`} draw={1} tone="accent" width={2} />
        <Txt x={cx(10) + 60} y={480} size={16} anchor="end" tone="accent" weight={600}>answer: "the store"</Txt>
      </In>
      <In t={io(p, 0.75, 0.85)}><Txt x={60} y={160} size={14} tone="muted">best span: max S·Tᵢ + E·Tⱼ with j ≥ i</Txt></In>
      <In t={io(p, 0.75, 0.85)}><Txt x={60} y={182} size={14} tone="muted">(probabilities illustrative)</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={510} size={17} anchor="middle" tone="muted">Only S and E are new. SQuAD 2.0's "no answer" points both at [CLS].</Txt></In>
    </g>
  )
}

function Results({ p }: Frame) {
  const t = io(p, 0.08, 0.45)
  const data = [
    { label: 'BiLSTM+ELMo+Attn', value: 71.0, tone: 'muted' as const },
    { label: 'Pre-OpenAI SOTA', value: 74.0, tone: 'muted' as const },
    { label: 'OpenAI GPT', value: 75.1, tone: 'muted' as const },
    { label: 'BERT-Base', value: 79.6, tone: 'b' as const },
    { label: 'BERT-Large', value: 82.1, tone: 'accent' as const },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Results" title="State of the art on 11 tasks" />
      <Txt x={60} y={118} size={16} tone="muted" o={t}>GLUE test, average over 8 tasks (Table 1, excludes WNLI)</Txt>
      <Bars x={40} y={138} w={620} data={data.map(d => ({ ...d, value: d.value - 65 }))} max={18} t={t} row={48} labelW={200} fmt={v => (v + 65).toFixed(1)} />
      <Txt x={240} y={390} size={13} tone="muted" mono o={t}>(axis starts at 65)</Txt>
      <In t={io(p, 0.45, 0.58)} dx={20} dy={0}>
        <Box x={680} y={110} w={240} h={110} tone="accent" fill={0.12} />
        <Txt x={800} y={146} size={36} anchor="middle" weight={650} tone="accent" mono>93.2</Txt>
        <Txt x={800} y={186} size={14} anchor="middle" tone="muted">SQuAD v1.1 test F1 (ensemble)</Txt>
        <Txt x={800} y={204} size={14} anchor="middle" tone="muted">human: 91.2</Txt>
      </In>
      <In t={io(p, 0.55, 0.68)} dx={20} dy={0}>
        <Box x={680} y={236} w={240} h={90} tone="c" fill={0.12} />
        <Txt x={800} y={268} size={30} anchor="middle" weight={650} tone="c" mono>83.1</Txt>
        <Txt x={800} y={302} size={14} anchor="middle" tone="muted">SQuAD 2.0 test F1, +5.1</Txt>
      </In>
      <In t={io(p, 0.65, 0.78)} dx={20} dy={0}>
        <Box x={680} y={342} w={240} h={90} tone="b" fill={0.12} />
        <Txt x={800} y={374} size={30} anchor="middle" weight={650} tone="b" mono>86.7%</Txt>
        <Txt x={800} y={408} size={14} anchor="middle" tone="muted">MNLI accuracy, +4.6</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={480} size={17} anchor="middle" tone="muted">Official GLUE score: 80.5 for BERT-Large against 72.8 for GPT.</Txt></In>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={510} size={15} anchor="middle" tone="muted">BERT-Base and GPT are nearly the same model apart from the attention mask.</Txt></In>
    </g>
  )
}

const ABL = {
  cols: ['MNLI-m', 'QNLI', 'MRPC', 'SST-2', 'SQuAD'],
  rows: [
    { name: 'BERT-Base', v: [84.4, 88.4, 86.7, 92.7, 88.5] },
    { name: 'No NSP', v: [83.9, 84.9, 86.5, 92.6, 87.9] },
    { name: 'Left-to-right, no NSP', v: [82.1, 84.3, 77.5, 92.1, 77.8] },
    { name: '+ BiLSTM on top', v: [82.1, 84.1, 75.7, 91.6, 84.9] },
  ],
}

function Ablation({ p }: Frame) {
  const x0 = 330, cw = 112, y0 = 150, rh = 58
  return (
    <g>
      <SceneHead p={p} kicker="Ablations" title="What made the difference?" />
      <In t={io(p, 0.02, 0.1)}>
        {ABL.cols.map((c, j) => <Txt key={c} x={x0 + j * cw + cw / 2} y={y0 - 22} size={15} anchor="middle" mono tone="muted">{c}</Txt>)}
        <Txt x={60} y={y0 - 22} size={13} tone="muted">Dev set, BERT-Base size</Txt>
      </In>
      {ABL.rows.map((r, i) => {
        const t = io(p, 0.08 + i * 0.14, 0.2 + i * 0.14)
        return (
          <In key={r.name} t={t} dx={-10} dy={0}>
            <Txt x={60} y={y0 + i * rh + 22} size={17} tone={i === 0 ? 'accent' : 'ink'} weight={i === 0 ? 650 : 400}>{r.name}</Txt>
            {r.v.map((v, j) => {
              const drop = ABL.rows[0].v[j] - v
              return (
                <g key={j}>
                  <rect x={x0 + j * cw + 6} y={y0 + i * rh} width={cw - 12} height={44} rx={6}
                    fill={drop >= 1 ? 'var(--pv-d)' : 'var(--pv-c)'} fillOpacity={i === 0 ? 0.08 : Math.min(0.75, 0.08 + drop * 0.06)} stroke="var(--pv-rule)" />
                  <Txt x={x0 + j * cw + cw / 2} y={y0 + i * rh + 22} size={17} anchor="middle" mono weight={drop >= 3 ? 650 : 400}>{v.toFixed(1)}</Txt>
                </g>
              )
            })}
          </In>
        )
      })}
      <In t={io(p, 0.66, 0.78)}>
        <Txt x={60} y={398} size={16}>Dropping NSP costs 3.5 points on QNLI. Going left-to-right (like GPT) costs</Txt>
        <Txt x={60} y={424} size={16}>9.2 on MRPC and 10.7 on SQuAD. A BiLSTM on top only partly repairs SQuAD.</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={495} size={17} anchor="middle" tone="muted">Same data and fine-tuning for all rows: the gain comes from the tasks and the bidirectionality.</Txt></In>
    </g>
  )
}

const SIZES = [
  { l: 3, h: 768, a: 12, ppl: 5.84, mrpc: 79.8 },
  { l: 6, h: 768, a: 3, ppl: 5.24, mrpc: 82.2 },
  { l: 6, h: 768, a: 12, ppl: 4.68, mrpc: 84.8 },
  { l: 12, h: 768, a: 12, ppl: 3.99, mrpc: 86.7 },
  { l: 12, h: 1024, a: 16, ppl: 3.54, mrpc: 86.9 },
  { l: 24, h: 1024, a: 16, ppl: 3.23, mrpc: 87.8 },
]

function ModelSize({ p }: Frame) {
  const t = io(p, 0.1, 0.6)
  return (
    <g>
      <SceneHead p={p} kicker="Ablations" title="Bigger helps, even on a tiny dataset" />
      <Txt x={60} y={116} size={15} tone="muted" o={t}>layers · hidden · heads</Txt>
      <Txt x={240} y={116} size={15} tone="muted" o={t}>MRPC dev accuracy (axis starts at 75)</Txt>
      <Txt x={650} y={116} size={15} tone="muted" o={t} anchor="middle">MLM ppl</Txt>
      <Bars x={40} y={134} w={600} row={46} labelW={190} max={14} t={t}
        data={SIZES.map((s, i) => ({ label: `${s.l} · ${s.h} · ${s.a}`, value: s.mrpc - 75, tone: (i === 3 ? 'b' : i === 5 ? 'accent' : 'muted') as Tone }))}
        fmt={v => (v + 75).toFixed(1)} />
      {SIZES.map((s, i) => <Txt key={i} x={650} y={134 + i * 46 + 19} size={16} mono anchor="middle" tone="c" o={io(p, 0.35 + i * 0.04, 0.45 + i * 0.04)}>{s.ppl.toFixed(2)}</Txt>)}
      <In t={io(p, 0.6, 0.72)} dx={16} dy={0}>
        <Box x={710} y={140} w={210} h={200} tone="accent" fill={0.08} />
        <Txt x={815} y={176} size={30} anchor="middle" weight={650} tone="accent" mono>3,600</Txt>
        <Txt x={815} y={210} size={15} anchor="middle" tone="muted">labelled examples</Txt>
        <Txt x={815} y={232} size={15} anchor="middle" tone="muted">in MRPC</Txt>
        <Txt x={815} y={274} size={15} anchor="middle">still +8 points from</Txt>
        <Txt x={815} y={296} size={15} anchor="middle">the smallest to the</Txt>
        <Txt x={815} y={318} size={15} anchor="middle">largest model</Txt>
      </In>
      <In t={io(p, 0.75, 0.86)}><Txt x={60} y={430} size={15} tone="muted">Rows: BERT-Base is 12 · 768 · 12, BERT-Large is 24 · 1024 · 16. Lower perplexity, better accuracy.</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={500} size={17} anchor="middle" tone="muted">The paper's claim: scale pays off on small tasks too, if the model is well pre-trained.</Txt></In>
    </g>
  )
}

function Takeaways({ p }: Frame) {
  const cards = [
    ['Encoders understand', 'Classification, NER, search embeddings: an encoder is the cheap right tool.'],
    ['Pre-train once, fine-tune', 'One public checkpoint, then a few epochs per task on one GPU.'],
    ['Masking is the trick', 'Hide 15% of tokens and predict them from both sides: 80/10/10.'],
    ['What came after', 'RoBERTa dropped NSP, DistilBERT shrank it, sentence-transformers made it embed.'],
  ]
  return (
    <g>
      <SceneHead p={p} kicker="What it means for you" title="Four things to remember" />
      {cards.map(([h, b], i) => (
        <In key={h} t={stagger(p, i, 4, 0.05, 0.6, 0.4)}>
          <Box x={60 + (i % 2) * 430} y={110 + Math.floor(i / 2) * 175} w={410} h={155} tone={(['accent', 'b', 'c', 'd'] as const)[i]} fill={0.08} />
          <Txt x={84 + (i % 2) * 430} y={148 + Math.floor(i / 2) * 175} size={22} weight={650} tone={(['accent', 'b', 'c', 'd'] as const)[i]}>{h}</Txt>
          <foreignObject x={84 + (i % 2) * 430} y={170 + Math.floor(i / 2) * 175} width={370} height={84}>
            <p className="pv-fo">{b}</p>
          </foreignObject>
        </In>
      ))}
      <In t={io(p, 0.75, 0.9)}><Txt x={480} y={500} size={18} anchor="middle" tone="muted">Next in the series: ViT, the same encoder reading image patches.</Txt></In>
    </g>
  )
}

// ---------- module ----------

const scenes: Scene[] = [
  { title: 'Title', View: Intro, ms: 7000, say: 'BERT, from Google in 2018. It took the encoder half of the Transformer, taught it to fill in hidden words, and became the model behind a whole generation of search, classification and embeddings.' },
  { title: 'One direction or two', View: Directions, say: 'Before BERT, pre-trained language models read in one direction. OpenAI GPT is left to right, so each word only sees the words before it. ELMo trains a left-to-right and a right-to-left LSTM separately and glues them together at the end. BERT lets every word use both sides, in every layer.' },
  { title: 'Seeing itself', View: SeeItself, say: 'Why not just train a normal language model with attention in both directions? Because the answer leaks. If "is" must predict the next word, layer one already holds "hairy", and layer two copies it over. The fix is to hide the word and ask the model what was there.' },
  { title: 'Masked LM', View: MaskedLM, say: 'That is the masked language model. Pick fifteen percent of the tokens at random, hide them, and run the whole sequence through the encoder. At each hidden position, a softmax over the 30,000 word pieces guesses the original. Only those positions count toward the loss.' },
  { title: 'The 80/10/10 rule', View: Split, say: 'A chosen token is not always replaced by the mask symbol. Eighty percent of the time it becomes mask, ten percent a random word, ten percent it stays the same. The mask symbol never appears when you fine-tune, so the model must keep a good representation of every token, not just the masked ones.' },
  { title: 'Next sentence prediction', View: NSP, say: 'The second task works on pairs. Half the time sentence B really follows sentence A, half the time it is random. The output at the CLS token predicts which. The final model gets 97 to 98 percent right. It teaches the model to compare two texts, which question answering and inference need.' },
  { title: 'Input representation', View: InputRep, say: 'Every input is one sequence. CLS goes first, SEP closes each sentence. Each token gets three learned embeddings: what the token is, whether it belongs to sentence A or B, and its position. They are added together into one vector per token.' },
  { title: 'Pre-training', View: Pretraining, say: 'Pre-training used BooksCorpus and English Wikipedia, 3.3 billion words. BERT Base has 12 layers and 110 million parameters, the same size as GPT. BERT Large has 24 layers and 340 million. Each took four days on Cloud TPUs, for a million steps.' },
  { title: 'Fine-tuning', View: FineTune, say: 'Fine-tuning reuses the same weights for every task. For classification, the CLS output goes into one small layer. For question answering, two vectors pick the start and end of the answer. For tagging, every token gets a label. Each result in the paper trains in at most an hour on one Cloud TPU.' },
  { title: 'Question answering', View: QASpan, say: 'Here is the span head. A start vector S is dotted with every paragraph token and softmaxed. An end vector E does the same. The best span maximises the start score plus the end score. For SQuAD 2.0, an unanswerable question points both at CLS. These probabilities are made up.' },
  { title: 'Results', View: Results, say: 'Results. On GLUE, BERT Large averages 82.1 against 75.1 for GPT. SQuAD 1.1 test F1 reached 93.2, above the human score of 91.2. SQuAD 2.0 gained 5.1 points, and MNLI reached 86.7 percent. Eleven tasks, new state of the art on all of them.' },
  { title: 'Ablations', View: Ablation, say: 'What mattered? Without next sentence prediction, QNLI drops three and a half points. Train left to right like GPT and MRPC drops nine points, SQuAD almost eleven. Adding a BiLSTM on top only partly repairs it. Bidirectionality is the main win.' },
  { title: 'Model size', View: ModelSize, say: 'Bigger models helped every task. Going from 3 layers to 24, MRPC accuracy rises from 79.8 to 87.8, even though MRPC has only 3,600 training examples. Masked LM perplexity falls the whole way. Scale pays off on small tasks too, as long as the model is well pre-trained.' },
  { title: 'Takeaways', View: Takeaways, say: 'Four things to keep. Encoders understand text and are cheap to run. Pre-train once, fine-tune per task. Masking is what makes deep bidirectional training possible. And later work kept the idea while dropping next sentence prediction, shrinking the model, and turning it into an embedding engine.' },
]

export const deck = { title: 'BERT', subtitle: 'Masked language modelling, scene by scene', scenes }

export const figures: PaperModule['figures'] = {
  'directions': { caption: 'GPT sees only the left context. ELMo joins two one-way LSTMs at the top. BERT uses both sides in every layer.', ms: 8000, h: 540, View: Directions },
  'see-itself': { caption: 'With attention in both directions, the word to predict leaks in through a lower layer. Masking it removes the leak.', ms: 8000, h: 540, View: SeeItself },
  'masked-lm': { caption: 'Masked LM: about 15% of tokens are hidden and predicted from both sides. The pick and the probabilities are illustrative.', ms: 8000, h: 540, View: MaskedLM },
  'mask-80-10-10': { caption: 'A chosen token becomes [MASK] 80% of the time, a random word 10%, and stays unchanged 10%.', ms: 8000, h: 540, View: Split },
  'nsp': { caption: 'Next sentence prediction on the two examples from the paper\'s appendix. 50% real pairs, 50% random.', ms: 7500, h: 540, View: NSP },
  'input-embeddings': { caption: 'Token + segment + position embeddings, summed (the paper\'s Figure 2).', ms: 7500, h: 540, View: InputRep },
  'pretraining': { caption: 'Pre-training data and the two model sizes.', ms: 7000, h: 540, View: Pretraining },
  'fine-tune-tasks': { caption: 'The four fine-tuning shapes from the paper\'s Figure 4. Only the output layer is new.', ms: 7500, h: 540, View: FineTune },
  'qa-span': { caption: 'SQuAD: start and end vectors score every paragraph token. Probabilities are illustrative.', ms: 8000, h: 540, View: QASpan },
  'ablation': { caption: 'Table 5 of the paper: removing NSP, then removing bidirectionality. Darker cells lost more.', ms: 7500, h: 540, View: Ablation },
  'model-size': { caption: 'Table 6 of the paper: larger models, lower masked-LM perplexity, higher MRPC accuracy.', ms: 7500, h: 540, View: ModelSize },
}
