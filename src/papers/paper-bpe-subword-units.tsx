// Animated explainer for "Neural Machine Translation of Rare Words with Subword Units"
// (Sennrich, Haddow, Birch, ACL 2016). Part 1 of the paper series.
// Helpers: src/components/paper/kit.tsx · how a module is built: docs/paper-explainers.md
//
// Every number on screen comes from the paper (arXiv 1508.07909). The BPE steps are computed
// below with the same logic as the paper's Algorithm 1 on its own toy dictionary.
import {
  Arrow, Bars, Box, In, Path, SceneHead, Token, Txt,
  io, lerp, seg, stagger, stepOf, tokenRow, tokenW,
  type Frame, type PaperModule, type Scene, type Tone,
} from '../components/paper/kit'

// ---------- BPE, as in the paper's Algorithm 1 ----------

const EOW = '·' // the paper's end-of-word marker (written '</w>' in the Algorithm 1 code)

type Entry = { word: string; freq: number; syms: string[] }
type Pair = [string, string, number]

// The toy dictionary from Algorithm 1: low ×5, lower ×2, newest ×6, widest ×3.
const DICT: Entry[] = [
  { word: 'low', freq: 5 }, { word: 'lower', freq: 2 }, { word: 'newest', freq: 6 }, { word: 'widest', freq: 3 },
].map(e => ({ ...e, syms: [...e.word, EOW] }))

/** get_stats: count adjacent symbol pairs, weighted by word frequency (insertion order kept). */
function pairCounts(v: Entry[]): Pair[] {
  const m = new Map<string, Pair>()
  for (const e of v) for (let i = 0; i < e.syms.length - 1; i++) {
    const k = e.syms[i] + '\u0000' + e.syms[i + 1]
    const cur = m.get(k)
    if (cur) cur[2] += e.freq
    else m.set(k, [e.syms[i], e.syms[i + 1], e.freq])
  }
  return [...m.values()]
}

/** merge_vocab for one word: replace every adjacent (a, b) with ab, left to right. */
function mergeSyms(syms: string[], a: string, b: string) {
  const out: string[] = []
  for (let i = 0; i < syms.length; i++) {
    if (i < syms.length - 1 && syms[i] === a && syms[i + 1] === b) { out.push(a + b); i++ } else out.push(syms[i])
  }
  return out
}

type Step = { before: Entry[]; pairs: Pair[]; best: Pair; after: Entry[] }
const STEPS: Step[] = []
{
  let v = DICT
  for (let n = 0; n < 10; n++) {
    const pairs = pairCounts(v)
    let best = pairs[0]
    for (const q of pairs) if (q[2] > best[2]) best = q // like Python's max(): first of equals wins
    const after = v.map(e => ({ ...e, syms: mergeSyms(e.syms, best[0], best[1]) }))
    STEPS.push({ before: v, pairs, best, after })
    v = after
  }
}
const MERGES = STEPS.map(s => [s.best[0], s.best[1]] as [string, string])
const START_SYMBOLS = new Set(DICT.flatMap(e => e.syms)).size // 11

/** Apply the learned merges in order to a new word. Returns the state after each merge. */
function segmentHistory(word: string) {
  let s = [...word, EOW]
  const hist = [s]
  for (const [a, b] of MERGES) { s = mergeSyms(s, a, b); hist.push(s) }
  return hist
}

// ---------- small drawing helpers ----------

const chipsW = (syms: string[], size = 18, gap = 6) => syms.reduce((a, s) => a + tokenW(s, size), 0) + gap * (syms.length - 1)

/** A left-aligned row of token chips. `hi` = indices to highlight. */
function Chips({ x, y, syms, size = 18, h = 40, gap = 6, tone = 'ink', hi = [], hiTone = 'accent', o = 1 }: {
  x: number; y: number; syms: string[]; size?: number; h?: number; gap?: number; tone?: Tone; hi?: number[]; hiTone?: Tone; o?: number
}) {
  let cx = x
  return (
    <g opacity={o}>
      {syms.map((s, i) => {
        const w = tokenW(s, size)
        const on = hi.includes(i)
        const el = <Token key={i} x={cx} y={y} w={w} h={h} text={s} size={size} tone={on ? hiTone : tone} fill={on ? 0.3 : 0.08} />
        cx += w + gap
        return el
      })}
    </g>
  )
}

/** Index pairs (i, i+1) where syms has a then b. */
function pairHits(syms: string[], a: string, b: string) {
  const out: number[] = []
  for (let i = 0; i < syms.length - 1; i++) if (syms[i] === a && syms[i + 1] === b) { out.push(i, i + 1); i++ }
  return out
}

// ---------- scenes ----------

function Intro({ p }: Frame) {
  const parts = ['Abwasser', 'behandlungs', 'anlage']
  const close = io(p, 0.55, 0.8)
  const row = tokenRow(parts, 480, 20, lerp(36, 4, close))
  const tones: Tone[] = ['a', 'b', 'c']
  return (
    <g>
      <In t={io(p, 0, 0.15)}><Txt x={480} y={118} size={18} tone="accent" anchor="middle" mono>Sennrich, Haddow, Birch · Edinburgh · ACL 2016</Txt></In>
      <In t={io(p, 0.05, 0.25)}>
        <Txt x={480} y={185} size={40} anchor="middle" weight={650}>Neural Machine Translation of</Txt>
        <Txt x={480} y={237} size={40} anchor="middle" weight={650}>Rare Words with Subword Units</Txt>
      </In>
      <In t={io(p, 0.2, 0.35)}><Txt x={480} y={300} size={21} tone="muted" anchor="middle">Byte pair encoding: how text becomes tokens.</Txt></In>
      <In t={io(p, 0.28, 0.43)}><Txt x={480} y={336} size={21} tone="muted" anchor="middle">The tokenizer idea behind GPT, Llama and most LLMs.</Txt></In>
      {parts.map((w, i) => (
        <In key={w} t={io(p, 0.35 + i * 0.06, 0.5 + i * 0.06)}>
          <Token x={row[i][0]} y={395} w={row[i][1]} text={w} size={20} tone={tones[i]} fill={0.18} h={44} />
        </In>
      ))}
      <In t={io(p, 0.75, 0.9)}><Txt x={480} y={470} size={16} tone="muted" anchor="middle" italic>"sewage water treatment plant": one rare German word, three common pieces</Txt></In>
    </g>
  )
}

const UNK_ROWS: { w: string; known: boolean; ru?: string }[] = [
  { w: 'the', known: true }, { w: 'situation', known: true }, { w: 'research', known: true },
  { w: 'asinine', known: false }, { w: 'Mirzayeva', known: false }, { w: 'rakfisk', known: false },
]

function Unknown({ p }: Frame) {
  const y0 = 150, rh = 52
  const back = io(p, 0.62, 0.78)
  return (
    <g>
      <SceneHead p={p} kicker="The problem" title="A fixed word list turns rare words into UNK" />
      <In t={io(p, 0.05, 0.15)}>
        <rect x={330} y={118} width={200} height={322} rx={12} fill="var(--pv-b)" fillOpacity={0.06} stroke="var(--pv-b)" strokeDasharray="6 5" />
        <Txt x={430} y={462} size={15} anchor="middle" tone="b" mono>word vocabulary: 30 000 – 50 000</Txt>
      </In>
      {UNK_ROWS.map((r, i) => {
        const y = y0 + i * rh
        const t = stagger(p, i, UNK_ROWS.length, 0.08, 0.58, 0.45)
        const out = r.known ? r.w : 'UNK'
        return (
          <In key={r.w} t={t} dx={-14} dy={0}>
            <Token x={80} y={y - 20} text={r.w} size={18} tone={r.known ? 'ink' : 'd'} fill={0.08} />
            <Arrow x1={80 + tokenW(r.w) + 8} y1={y} x2={600} y2={y} draw={t} tone={r.known ? 'b' : 'd'} width={1.6} />
            <Token x={610} y={y - 20} text={out} size={18} tone={r.known ? 'b' : 'd'} fill={r.known ? 0.12 : 0.25} />
            {!r.known && <Txt x={760} y={y} size={15} mono tone="muted" o={back}>copy: {r.w}</Txt>}
          </In>
        )
      })}
      <In t={back}><Txt x={760} y={y0 + 2 * rh + 24} size={15} tone="accent" mono>back-off dictionary:</Txt></In>
      <In t={io(p, 0.72, 0.84)}><Txt x={760} y={462} size={15} tone="d">Russian needs Мирзаева</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={505} size={18} anchor="middle" tone="muted">Without the back-off, unseen words score 0.0 unigram F1 (WUnk, Tables 2 and 3).</Txt></In>
    </g>
  )
}

function RareWords({ p }: Frame) {
  const t = io(p, 0.1, 0.5)
  const data = [
    { label: 'compounds', value: 56, tone: 'a' as const },
    { label: 'names', value: 21, tone: 'b' as const },
    { label: 'loanwords', value: 6, tone: 'c' as const },
    { label: 'affixes', value: 5, tone: 'd' as const },
    { label: 'number', value: 1, tone: 'muted' as const },
    { label: 'code identifier', value: 1, tone: 'muted' as const },
  ]
  const ex = [
    { k: 'compound', tone: 'a' as const, a: 'Sonnensystem', b: '= Sonne + System' },
    { k: 'name', tone: 'b' as const, a: 'Barack Obama', b: '→ Барак Обама' },
    { k: 'loanword', tone: 'c' as const, a: 'claustrophobia', b: '→ Klaustrophobie' },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="The insight" title="Most rare words translate piece by piece" />
      <Txt x={48} y={118} size={15} tone="muted" o={io(p, 0.02, 0.1)}>100 rare tokens from the German training data (outside the top 50 000):</Txt>
      <Bars x={20} y={135} w={600} data={data} max={56} t={t} row={44} labelW={200} fmt={v => String(Math.round(v))} />
      {ex.map((e, i) => (
        <In key={e.k} t={io(p, 0.5 + i * 0.1, 0.62 + i * 0.1)} dx={16} dy={0}>
          <Txt x={660} y={150 + i * 100} size={14} mono tone={e.tone}>{e.k}</Txt>
          <Txt x={660} y={178 + i * 100} size={20}>{e.a}</Txt>
          <Txt x={660} y={206 + i * 100} size={18} tone="muted">{e.b}</Txt>
        </In>
      ))}
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={480} size={18} anchor="middle" tone="muted">So give the model the pieces, and let it learn to translate them.</Txt></In>
    </g>
  )
}

const GESUND = 'Gesundheitsforschungsinstitute'
const GESUND_BPE = ['Gesundheits', 'forsch', 'ungsinstitu', 'ten'] // BPE-60k output in Table 4

function Granularity({ p }: Frame) {
  const tw = io(p, 0.05, 0.2), tc = io(p, 0.28, 0.48), tb = io(p, 0.55, 0.72)
  const chars = [...GESUND]
  return (
    <g>
      <SceneHead p={p} kicker="The trade-off" title="Words, characters or something in between" />
      <In t={tw}>
        <Txt x={48} y={135} size={16} mono tone="b">words</Txt>
        <Token x={170} y={115} text={GESUND} size={17} tone="b" />
        <Arrow x1={520} y1={135} x2={580} y2={135} tone="d" draw={io(p, 0.15, 0.24)} />
        <In t={io(p, 0.18, 0.26)}><Token x={590} y={115} text="UNK" size={17} tone="d" fill={0.25} /><Txt x={680} y={135} size={15} tone="muted">if it is rare</Txt></In>
        <Txt x={170} y={180} size={15} tone="muted" mono>corpus: 100 m tokens · 1 750 000 types · 1079 unknown</Txt>
      </In>
      <In t={tc}>
        <Txt x={48} y={250} size={16} mono tone="c">characters</Txt>
        {chars.map((c, i) => (
          <g key={i} opacity={io(p, 0.28 + i * 0.006, 0.36 + i * 0.006)}>
            <rect x={170 + i * 25} y={232} width={22} height={36} rx={4} fill="var(--pv-c)" fillOpacity={0.12} stroke="var(--pv-c)" strokeWidth={1.2} />
            <Txt x={181 + i * 25} y={250} size={14} anchor="middle" mono>{c}</Txt>
          </g>
        ))}
        <Txt x={170} y={295} size={15} tone="muted" mono>corpus: 550 m tokens · 3 000 types · 0 unknown</Txt>
      </In>
      <In t={tb}>
        <Txt x={48} y={365} size={16} mono tone="accent">BPE</Txt>
        <Chips x={170} y={345} syms={GESUND_BPE} size={17} tone="accent" />
        <Txt x={170} y={410} size={15} tone="muted" mono>corpus: 112 m tokens · 63 000 types · 0 unknown</Txt>
      </In>
      <In t={io(p, 0.78, 0.88)}><Txt x={48} y={455} size={14} tone="muted">German training corpus, Table 1 (unknown = tokens in newstest2013). BPE split: the BPE-60k output in Table 4.</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={505} size={18} anchor="middle" tone="muted">Subwords: close to word-level length, a small vocabulary, nothing unknown.</Txt></In>
    </g>
  )
}

function Start({ p }: Frame) {
  const split = io(p, 0.2, 0.4)
  const syms = [...new Set(DICT.flatMap(e => e.syms))]
  return (
    <g>
      <SceneHead p={p} kicker="Byte pair encoding · step 0" title="Start from characters, plus an end-of-word mark" />
      {DICT.map((e, i) => {
        const y = 130 + i * 72
        return (
          <In key={e.word} t={io(p, 0.03 + i * 0.04, 0.13 + i * 0.04)}>
            <Txt x={60} y={y + 20} size={19}>{e.word}</Txt>
            <Txt x={140} y={y + 20} size={16} mono tone="muted">×{e.freq}</Txt>
            {split > 0 && <Chips x={200} y={y} syms={e.syms} size={20} gap={8} o={split} hi={[e.syms.length - 1]} hiTone="accent" />}
          </In>
        )
      })}
      <In t={io(p, 0.45, 0.6)} dx={16} dy={0}>
        <Txt x={640} y={135} size={16} mono tone="muted">symbol vocabulary</Txt>
        {syms.map((s, i) => (
          <Token key={s} x={640 + (i % 4) * 66} y={160 + Math.floor(i / 4) * 54} w={56} text={s} size={20} tone={s === EOW ? 'accent' : 'b'} />
        ))}
        <Txt x={640} y={340} size={34} weight={650} mono tone="b">{START_SYMBOLS}</Txt>
        <Txt x={690} y={342} size={17} tone="muted">symbols to begin with</Txt>
      </In>
      <In t={io(p, 0.65, 0.8)}>
        <Txt x={60} y={440} size={17} tone="accent">· marks the end of a word ('&lt;/w&gt;' in the paper's code).</Txt>
        <Txt x={60} y={466} size={17} tone="muted">So "est·" at a word's end differs from "est" inside one, and words can be rebuilt.</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={510} size={17} anchor="middle" tone="muted">The paper's toy dictionary: each word is weighted by how often it occurs.</Txt></In>
    </g>
  )
}

function PairCounts({ p }: Frame) {
  const s0 = STEPS[0]
  const top = [...s0.pairs].sort((a, b) => b[2] - a[2]).slice(0, 8)
  const t = io(p, 0.1, 0.45)
  const hi = io(p, 0.5, 0.62)
  const [a, b] = s0.best
  return (
    <g>
      <SceneHead p={p} kicker="Byte pair encoding · count" title="Count every adjacent pair, weighted by frequency" />
      {DICT.map((e, i) => {
        const y = 130 + i * 70
        return (
          <g key={e.word}>
            <Txt x={60} y={y + 20} size={16} mono tone="muted">{e.word} ×{e.freq}</Txt>
            <Chips x={190} y={y} syms={e.syms} size={18} gap={6} hi={hi > 0 ? pairHits(e.syms, a, b) : []} />
          </g>
        )
      })}
      <Txt x={560} y={118} size={15} mono tone="muted" o={io(p, 0.05, 0.12)}>top pairs in the dictionary</Txt>
      <Bars x={560} y={130} w={390} data={top.map((q, i) => ({ label: `${q[0]} ${q[1]}`, value: q[2], tone: (i === 0 && hi > 0 ? 'accent' : 'b') as Tone }))}
        max={9} t={t} row={36} labelW={80} fmt={v => String(Math.round(v))} />
      <In t={hi}>
        <Txt x={60} y={430} size={18} tone="accent" mono>e s: newest ×6 + widest ×3 = 9</Txt>
        <Txt x={560} y={430} size={15} tone="muted">Three pairs tie at 9.</Txt>
        <Txt x={560} y={452} size={15} tone="muted">Algorithm 1 keeps the first one counted.</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={505} size={18} anchor="middle" tone="muted">The most frequent pair becomes a new symbol: e + s → es.</Txt></In>
    </g>
  )
}

function MergeLoop({ p }: Frame) {
  const run = seg(p, 0.04, 0.86)
  const k = stepOf(run, 10)
  const local = run * 10 - k
  const st = STEPS[k]
  const showAfter = local > 0.4 || p >= 0.86
  const [a, b] = st.best
  const merged = a + b
  return (
    <g>
      <SceneHead p={p} kicker="Byte pair encoding · repeat" title="Merge, recount, merge again" />
      {DICT.map((e, i) => {
        const y = 125 + i * 72
        const syms = showAfter ? st.after[i].syms : st.before[i].syms
        const hi = showAfter ? syms.flatMap((s, j) => (s === merged ? [j] : [])) : pairHits(syms, a, b)
        return (
          <g key={e.word}>
            <Txt x={60} y={y + 20} size={16} mono tone="muted">{e.word} ×{e.freq}</Txt>
            <Chips x={180} y={y} syms={syms} size={18} gap={6} hi={hi} hiTone={showAfter ? 'accent' : 'b'} />
          </g>
        )
      })}
      <Txt x={60} y={440} size={18} mono tone="accent">merge {k + 1}: {a} + {b} (count {st.best[2]})</Txt>
      <Txt x={620} y={116} size={15} mono tone="muted">merges learned, in order</Txt>
      {MERGES.slice(0, k + (showAfter ? 1 : 0)).map(([x, y], j) => (
        <Txt key={j} x={620} y={145 + j * 29} size={16} mono tone={j === k ? 'accent' : 'ink'}>{String(j + 1).padStart(2, ' ')}. {x} + {y} → {x + y}</Txt>
      ))}
      <Txt x={620} y={450} size={18} mono tone="b">symbols: {START_SYMBOLS} + {k + (showAfter ? 1 : 0)} = {START_SYMBOLS + k + (showAfter ? 1 : 0)}</Txt>
      <In t={io(p, 0.88, 0.98)}><Txt x={480} y={505} size={18} anchor="middle" tone="muted">Ten merges: 11 symbols became 21. Frequent words like newest· are now one symbol.</Txt></In>
    </g>
  )
}

const UNSEEN = 'lowest'
const UNSEEN_HIST = segmentHistory(UNSEEN)

function Segment({ p }: Frame) {
  const run = seg(p, 0.1, 0.62)
  const k = p < 0.1 ? -1 : stepOf(run, 10)
  const state = UNSEEN_HIST[k + 1]
  const applied = (j: number) => UNSEEN_HIST[j + 1].length !== UNSEEN_HIST[j].length
  const row = tokenRow(state, 290, 24, 8)
  const others = ['slowest', 'newer'].map(w => ({ w, s: segmentHistory(w)[10] }))
  return (
    <g>
      <SceneHead p={p} kicker="Using the merges" title="Segment a word the model has never seen" />
      <Txt x={48} y={122} size={16} tone="muted">"{UNSEEN}" is not in the dictionary. Split it into characters, then replay the merges:</Txt>
      {state.map((s, i) => {
        const hi = k >= 0 && applied(k) && s === MERGES[k][0] + MERGES[k][1]
        return <Token key={i + s} x={row[i][0]} y={170} w={row[i][1]} h={50} text={s} size={24} tone={hi ? 'accent' : 'ink'} fill={hi ? 0.3 : 0.08} />
      })}
      {MERGES.map(([a, b], j) => {
        const done = j <= k
        const tone: Tone = !done ? 'muted' : applied(j) ? 'accent' : 'muted'
        return (
          <g key={j} opacity={done ? (applied(j) ? 1 : 0.45) : 0.25}>
            <Txt x={620} y={150 + j * 29} size={16} mono tone={tone}>{j === k ? '▶' : ' '} {a} + {b}{done && !applied(j) ? '   (no match)' : ''}</Txt>
          </g>
        )
      })}
      <In t={io(p, 0.66, 0.78)}>
        <Txt x={48} y={290} size={16} tone="muted">More unseen words, same ten merges:</Txt>
        {others.map((o, i) => (
          <g key={o.w}>
            <Txt x={60} y={345 + i * 64} size={19} mono>{o.w}</Txt>
            <Arrow x1={160} y1={345 + i * 64} x2={200} y2={345 + i * 64} />
            <Chips x={212} y={325 + i * 64} syms={o.s} size={18} tone="b" />
          </g>
        ))}
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={505} size={17} anchor="middle" tone="muted">Replay the merges in learned order. What doesn't merge stays as characters: never UNK.</Txt></In>
    </g>
  )
}

// Table 1 (German training corpus): # types vs # tokens.
const T1 = [
  { name: 'characters', types: 3000, tokens: 550, unk: 0, tone: 'c' as Tone, side: 'right' },
  { name: 'char bigrams', types: 20000, tokens: 306, unk: 34, tone: 'muted' as Tone, side: 'right' },
  { name: 'char trigrams', types: 120000, tokens: 214, unk: 59, tone: 'muted' as Tone, side: 'right' },
  { name: 'BPE', types: 63000, tokens: 112, unk: 0, tone: 'accent' as Tone, side: 'below' },
  { name: 'words', types: 1750000, tokens: 100, unk: 1079, tone: 'd' as Tone, side: 'above' },
]

function Tradeoff({ p }: Frame) {
  const X = (types: number) => 150 + ((Math.log10(types) - 3) / 3.5) * 450
  const Y = (tok: number) => 440 - (tok / 600) * 300
  const axes = io(p, 0, 0.12)
  return (
    <g>
      <SceneHead p={p} kicker="The one knob" title="The number of merges sets the vocabulary size" />
      <g opacity={axes}>
        <line x1={150} y1={440} x2={610} y2={440} stroke="var(--pv-rule)" strokeWidth={1.5} />
        <line x1={150} y1={130} x2={150} y2={440} stroke="var(--pv-rule)" strokeWidth={1.5} />
        {[1e3, 1e4, 1e5, 1e6].map(v => <Txt key={v} x={X(v)} y={456} size={13} anchor="middle" mono tone="muted">{v.toLocaleString('en-US').replace(/,/g, ' ')}</Txt>)}
        {[0, 200, 400, 600].map(v => <Txt key={v} x={140} y={Y(v)} size={13} anchor="end" mono tone="muted">{v} m</Txt>)}
        <Txt x={380} y={478} size={14} anchor="middle" tone="muted">vocabulary size (# types, log scale)</Txt>
        <Txt x={160} y={124} size={14} tone="muted">text length (# tokens)</Txt>
      </g>
      <Path d={`M${X(3000)},${Y(550)} Q${X(30000)},${Y(200)} ${X(63000)},${Y(112)} T${X(1750000)},${Y(100)}`} draw={io(p, 0.6, 0.78)} tone="accent" width={1.5} dashed o={0.7} />
      {T1.map((d, i) => {
        const t = io(p, 0.12 + i * 0.08, 0.22 + i * 0.08)
        const x = X(d.types), y = Y(d.tokens)
        const lbl = `${d.name} · ${d.unk} unknown`
        const pos = d.side === 'right' ? { x: x + 12, y, a: 'start' as const } : d.side === 'below' ? { x, y: y + 22, a: 'middle' as const } : { x: x - 4, y: y - 22, a: 'end' as const }
        return (
          <In key={d.name} t={t}>
            <circle cx={x} cy={y} r={8} fill={`var(--pv-${d.tone})`} />
            <Txt x={pos.x} y={pos.y} size={14} anchor={pos.a} tone={d.tone === 'muted' ? 'muted' : d.tone}>{lbl}</Txt>
          </In>
        )
      })}
      <In t={io(p, 0.55, 0.68)} dx={16} dy={0}>
        <Txt x={660} y={150} size={18} weight={600}>One hyperparameter:</Txt>
        <Txt x={660} y={176} size={18} weight={600}>the number of merges</Txt>
        <Txt x={660} y={222} size={16} tone="muted">0 merges → characters</Txt>
        <Txt x={660} y={248} size={16} tone="muted">more merges → bigger vocabulary,</Txt>
        <Txt x={660} y={270} size={16} tone="muted">shorter text</Txt>
        <Txt x={660} y={312} size={16} tone="b" mono>vocab = chars + merges</Txt>
      </In>
      <In t={io(p, 0.7, 0.82)} dx={16} dy={0}>
        <Txt x={660} y={360} size={16} tone="accent">BPE: 59 500 merges</Txt>
        <Txt x={660} y={384} size={16} tone="accent">joint BPE: 89 500 merges</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={510} size={17} anchor="middle" tone="muted">Table 1, German training corpus: BPE is nearly as short as words, with no unknown tokens.</Txt></In>
    </g>
  )
}

function Joint({ p }: Frame) {
  const rows = [
    { y: 150, en: ['Mirz', 'ayeva'], ru: ['Мир', 'за', 'ева'], note: "pieces don't line up", tone: 'muted' as Tone },
    { y: 212, en: ['rak', 'f', 'isk'], ru: ['пра', 'ф', 'иск'], note: '✗ п added, к lost', tone: 'd' as Tone },
    { y: 330, en: ['Mir', 'za', 'yeva'], ru: ['Мир', 'за', 'ева'], note: 'pieces line up', tone: 'muted' as Tone },
    { y: 392, en: ['rak', 'f', 'isk'], ru: ['рак', 'ф', 'иска'], note: '✓ ракфиска', tone: 'c' as Tone },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Joint BPE" title="Learn one set of merges for both languages" />
      <In t={io(p, 0.04, 0.12)}><Txt x={48} y={118} size={17} tone="d">Separate BPE per language (BPE-60k), English → Russian</Txt></In>
      <In t={io(p, 0.44, 0.52)}><Txt x={48} y={298} size={17} tone="c">Joint BPE on both languages (BPE-J90k)</Txt></In>
      {rows.map((r, i) => {
        const t = io(p, (i < 2 ? 0.1 : 0.5) + (i % 2) * 0.14, (i < 2 ? 0.22 : 0.62) + (i % 2) * 0.14)
        const ew = chipsW(r.en, 18)
        return (
          <In key={i} t={t} dx={-12} dy={0}>
            <Chips x={70} y={r.y - 20} syms={r.en} size={18} h={38} tone={i < 2 ? 'd' : 'c'} />
            <Arrow x1={70 + ew + 14} y1={r.y} x2={360} y2={r.y} draw={t} />
            <Chips x={372} y={r.y - 20} syms={r.ru} size={18} h={38} tone={i < 2 ? 'd' : 'c'} />
            <Txt x={640} y={r.y} size={16} tone={r.tone}>{r.note}</Txt>
          </In>
        )
      })}
      <In t={io(p, 0.78, 0.88)}><Txt x={480} y={460} size={14} anchor="middle" tone="muted">Merges learned on English + Russian text together (Russian transliterated to Latin with ISO-9, then mapped back).</Txt></In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={500} size={18} anchor="middle" tone="muted">A name splits the same way on both sides, so it can be transliterated piece by piece.</Txt></In>
    </g>
  )
}

function Results({ p }: Frame) {
  const t = io(p, 0.08, 0.42)
  const sys = ['WUnk', 'WDict', 'C2-50k', 'BPE-60k', 'BPE-J90k']
  const tones: Tone[] = ['muted', 'muted', 'b', 'b', 'accent']
  const rare = [20.4, 36.8, 40.5, 40.9, 41.8]
  const oov = [0.0, 6.6, 17.4, 15.6, 18.3]
  return (
    <g>
      <SceneHead p={p} kicker="Results · WMT15, newstest2015" title="Rare and unseen words get translated" />
      <Txt x={40} y={120} size={16} tone="muted">Rare words, English→German (unigram F1 %)</Txt>
      <Bars x={10} y={135} w={450} data={sys.map((s, i) => ({ label: s, value: rare[i], tone: tones[i] }))} max={45} t={t} row={40} labelW={110} fmt={v => v.toFixed(1)} />
      <Txt x={510} y={120} size={16} tone="muted">Unseen words, English→Russian (unigram F1 %)</Txt>
      <Bars x={480} y={135} w={450} data={sys.map((s, i) => ({ label: s, value: oov[i], tone: tones[i] }))} max={20} t={t} row={40} labelW={110} fmt={v => v.toFixed(1)} />
      <In t={io(p, 0.5, 0.64)}>
        <Box x={60} y={355} w={380} h={92} tone="b" fill={0.1} />
        <Txt x={250} y={385} size={30} anchor="middle" weight={650} tone="b" mono>+1.1 BLEU</Txt>
        <Txt x={250} y={423} size={15} anchor="middle" tone="muted">EN→DE, best subword ensemble vs WDict</Txt>
      </In>
      <In t={io(p, 0.6, 0.74)}>
        <Box x={520} y={355} w={380} h={92} tone="accent" fill={0.1} />
        <Txt x={710} y={385} size={30} anchor="middle" weight={650} tone="accent" mono>+1.3 BLEU</Txt>
        <Txt x={710} y={423} size={15} anchor="middle" tone="muted">EN→RU, best subword ensemble vs WDict</Txt>
      </In>
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={500} size={17} anchor="middle" tone="muted">WDict = word model + back-off dictionary. Rare words are only 9–11% of the test sets, so BLEU moves less.</Txt></In>
    </g>
  )
}

function After({ p }: Frame) {
  const items = [
    { h: 'Byte-level BPE (GPT-2)', b: 'Start from raw bytes, not characters. Any text, any script: no unknown symbol at all.', tone: 'b' as Tone },
    { h: 'SentencePiece', b: 'Learns from raw text with no word splitting first. Spaces become a ▁ symbol.', tone: 'c' as Tone },
    { h: 'tiktoken', b: "OpenAI's fast BPE library: the same merge idea, the tokenizer behind its models.", tone: 'd' as Tone },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="What came after" title="Same loop, different starting alphabet" />
      <In t={io(p, 0.03, 0.15)}>
        <Box x={48} y={200} w={270} h={150} tone="accent" fill={0.1} />
        <Txt x={68} y={232} size={20} weight={650} tone="accent">This paper</Txt>
        <foreignObject x={68} y={252} width={236} height={92}><p className="pv-fo">Characters, words split on spaces, an end-of-word mark.</p></foreignObject>
      </In>
      {items.map((it, i) => {
        const y = 112 + i * 128
        const t = stagger(p, i, 3, 0.18, 0.7, 0.4)
        return (
          <g key={it.h}>
            <Arrow x1={320} y1={275} x2={400} y2={y + 55} draw={t} tone={it.tone} />
            <In t={t} dx={16} dy={0}>
              <Box x={410} y={y} w={500} h={110} tone={it.tone} fill={0.08} />
              <Txt x={430} y={y + 28} size={19} weight={650} tone={it.tone}>{it.h}</Txt>
              <foreignObject x={430} y={y + 44} width={465} height={62}><p className="pv-fo">{it.b}</p></foreignObject>
            </In>
          </g>
        )
      })}
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={510} size={18} anchor="middle" tone="muted">Count pairs, merge the top one, repeat: still how LLM tokenizers are built.</Txt></In>
    </g>
  )
}

function Takeaways({ p }: Frame) {
  const cards = [
    ['You pay per token', 'Prices and context windows count tokens. Use the model\'s own tokenizer.'],
    ['Letters are invisible', 'It sees [low][est·], not l-o-w-e-s-t, so counting letters is hard.'],
    ['Numbers split oddly', 'Digits merge by frequency into uneven chunks. Do the maths in code.'],
    ['Other languages cost more', 'English-heavy merges split other scripts finer: more tokens per word.'],
  ]
  const tones: Tone[] = ['accent', 'b', 'c', 'd']
  return (
    <g>
      <SceneHead p={p} kicker="What it means for you" title="Four things to remember" />
      {cards.map(([h, b], i) => (
        <In key={h} t={stagger(p, i, 4, 0.05, 0.6, 0.4)}>
          <Box x={60 + (i % 2) * 430} y={120 + Math.floor(i / 2) * 170} w={410} h={150} tone={tones[i]} fill={0.08} />
          <Txt x={84 + (i % 2) * 430} y={160 + Math.floor(i / 2) * 170} size={22} weight={650} tone={tones[i]}>{h}</Txt>
          <foreignObject x={84 + (i % 2) * 430} y={180 + Math.floor(i / 2) * 170} width={370} height={80}>
            <p className="pv-fo">{b}</p>
          </foreignObject>
        </In>
      ))}
      <In t={io(p, 0.75, 0.9)}><Txt x={480} y={500} size={18} anchor="middle" tone="muted">Next in the series: Attention Is All You Need, the model these tokens feed.</Txt></In>
    </g>
  )
}

// ---------- module ----------

const scenes: Scene[] = [
  { title: 'Title', View: Intro, ms: 7000, say: 'Neural Machine Translation of Rare Words with Subword Units, from Edinburgh in 2016. It brought byte pair encoding, an old compression trick, to neural translation. Most LLMs still turn text into tokens this way.' },
  { title: 'The UNK problem', View: Unknown, say: 'Translation models had a fixed list of thirty to fifty thousand words. Anything outside it became UNK. The usual patch was a dictionary that copied or looked up the source word, which fails when a name has to change alphabet. With no patch at all, unseen words scored zero.' },
  { title: 'Rare words have parts', View: RareWords, say: 'The authors looked at one hundred rare German words. Fifty-six were compounds, twenty-one were names, six were loanwords. Most of them can be translated from smaller pieces, like Sonnensystem from Sonne and System.' },
  { title: 'Words vs characters', View: Granularity, say: 'Words give short text but a huge vocabulary, and rare words are lost. Characters never fail, but the text gets more than five times longer. Subword units sit in between: close to word length, a small vocabulary, and nothing unknown.' },
  { title: 'Step 0: characters', View: Start, say: 'Here is the algorithm on the paper\'s own toy example. Low appears five times, lower twice, newest six times and widest three times. Every word is split into characters, plus a mark for the end of the word. That gives eleven starting symbols.' },
  { title: 'Count the pairs', View: PairCounts, say: 'Count every pair of neighbouring symbols, weighted by how often the word occurs. E S appears six times in newest and three in widest, so nine. It ties with two other pairs, and the code keeps the first. E and S merge into one symbol.' },
  { title: 'Merge and repeat', View: MergeLoop, ms: 16000, say: 'Now repeat. After each merge, recount and merge the new top pair. E S plus T gives E S T, then the end-of-word version. L O, then L O W, then N E W, then the whole word newest. After ten merges, eleven symbols have become twenty-one.' },
  { title: 'Segment a new word', View: Segment, ms: 13000, say: 'To encode a word the model has never seen, like lowest, split it into characters and replay the merges in the order they were learned. It comes out as low plus est. Pieces that never merge stay as characters, so no word is ever unknown.' },
  { title: 'One knob', View: Tradeoff, say: 'The only setting is the number of merges. Zero merges gives characters. More merges give a bigger vocabulary and shorter text. On the German data, about sixty thousand merges kept the text almost as short as whole words, with no unknown tokens.' },
  { title: 'Joint BPE', View: Joint, say: 'If English and Russian learn their merges separately, a name splits differently on each side, and the model learns bad mappings, like rakfisk losing a letter. Learning one set of merges on both languages keeps the pieces aligned, and the name comes out right.' },
  { title: 'Results', View: Results, say: 'On rare words, English to German, unigram F1 rose from 36.8 for the dictionary baseline to 41.8 with joint BPE. On unseen words in Russian, from 6.6 to 18.3. Overall BLEU improved by up to 1.1 and 1.3 points.' },
  { title: 'What came after', View: After, say: 'The loop survived almost unchanged. GPT-2 runs it on raw bytes, so no input is ever unknown. SentencePiece learns from raw text and treats spaces as a symbol. Tiktoken is OpenAI\'s fast implementation that runs behind its models.' },
  { title: 'Takeaways', View: Takeaways, say: 'Four things to keep. You pay per token, not per word. The model never sees letters, so counting them is hard. Numbers split unevenly. And text in other languages often costs more tokens.' },
]

export const deck = { title: 'Rare Words with Subword Units (BPE)', subtitle: 'How text becomes tokens, scene by scene', scenes }

export const figures: PaperModule['figures'] = {
  'unk-problem': { caption: 'A word-level model maps every word outside its fixed list to UNK. The back-off dictionary can only copy or look up. (Known/unknown split is illustrative; the UNK words are from Tables 4 and 5.)', ms: 7000, h: 540, View: Unknown },
  'rare-words': { caption: 'The paper\'s analysis of 100 rare German tokens: most are compounds, names or loanwords that translate piece by piece.', ms: 6500, h: 540, View: RareWords },
  'granularity': { caption: 'One word, three ways to cut it. Corpus numbers are from Table 1 (German training data).', ms: 7000, h: 540, View: Granularity },
  'bpe-start': { caption: 'The toy dictionary from Algorithm 1, split into characters plus an end-of-word mark: 11 symbols.', ms: 6500, h: 540, View: Start },
  'pair-counts': { caption: 'Pair counts weighted by word frequency. e + s wins with 9 (a tie, broken by order).', ms: 7000, h: 540, View: PairCounts },
  'merge-loop': { caption: 'Ten merges of Algorithm 1 on the toy dictionary. Each merge adds one symbol: 11 → 21.', ms: 14000, h: 540, View: MergeLoop },
  'segment-unseen': { caption: 'An unseen word is split into characters and the merges are replayed in order: lowest → low + est·.', ms: 10000, h: 540, View: Segment },
  'vocab-tradeoff': { caption: 'Table 1: vocabulary size against text length for the German training corpus.', ms: 8000, h: 540, View: Tradeoff },
  'joint-bpe': { caption: 'Table 5: separate encodings split names inconsistently; joint BPE keeps the pieces aligned.', ms: 8000, h: 540, View: Joint },
  'results': { caption: 'Unigram F1 on rare (EN→DE) and unseen (EN→RU) words, ensembles, Tables 2 and 3.', ms: 7000, h: 540, View: Results },
}
