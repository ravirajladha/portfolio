// Animated explainer for a LinkedIn post: "I built a mentor that only answers from my notes".
// Not a paper: it tells the build log of a small local RAG mentor (C:\dev\rag-mentor-demo,
// llama3.2:1b + nomic-embed-text on Ollama) over my BITS NLP Applications class notes.
// Every model output quoted on screen is copied from the real runs in rag-mentor-demo/runs/
// (shortened with "…" only). See src/components/paper/kit.tsx and docs/paper-explainers.md.
import {
  Arrow, Box, In, SceneHead, Txt,
  io, stagger,
  type Frame, type PaperModule, type Scene, type Tone,
} from '../components/paper/kit'

// ---------- helpers ----------

/** Greedy word wrap by an estimated glyph width, so long quotes fit a column. */
function wrap(text: string, width: number, size: number) {
  const max = Math.max(8, Math.floor(width / (size * 0.5)))
  const lines: string[] = []
  let cur = ''
  for (const w of text.split(/\s+/)) {
    if ((cur + ' ' + w).trim().length > max) { lines.push(cur); cur = w } else cur = (cur + ' ' + w).trim()
  }
  if (cur) lines.push(cur)
  return lines
}

function Para({ x, y, w, text, size = 17, tone = 'ink', lh = 1.4, mono = false, italic = false }: {
  x: number; y: number; w: number; text: string; size?: number; tone?: Tone; lh?: number; mono?: boolean; italic?: boolean
}) {
  return (
    <g>
      {wrap(text, w, mono ? size * 1.12 : size).map((l, i) => (
        <Txt key={i} x={x} y={y + i * size * lh} size={size} tone={tone} mono={mono} italic={italic}>{l}</Txt>
      ))}
    </g>
  )
}

/** A chat-style card: who is speaking on top, wrapped text below. */
function Card({ x, y, w, h, who, text, tone = 'ink', size = 16 }: { x: number; y: number; w: number; h: number; who: string; text: string; tone?: Tone; size?: number }) {
  h = Math.max(h, 40 + wrap(text, w - 32, size).length * size * 1.4)   // grow to fit the wrapped text
  return (
    <g>
      <Box x={x} y={y} w={w} h={h} tone={tone} fill={0.08} />
      <Txt x={x + 16} y={y + 22} size={13} tone={tone} mono>{who}</Txt>
      <Para x={x + 16} y={y + 50} w={w - 32} text={text} size={size} />
    </g>
  )
}

function Stamp({ x, y, text, tone, t }: { x: number; y: number; text: string; tone: Tone; t: number }) {
  if (t <= 0) return null
  const w = text.length * 11.5 + 28
  return (
    <g opacity={t} transform={`rotate(-6 ${x} ${y}) translate(${x - w / 2} ${y - 18})`}>
      <rect width={w} height={36} rx={6} fill="none" stroke={`var(--pv-${tone})`} strokeWidth={2.5} />
      <Txt x={w / 2} y={18} size={18} tone={tone} anchor="middle" weight={700} mono>{text}</Txt>
    </g>
  )
}

const Takeaway = ({ p, text }: { p: number; text: string }) => (
  <In t={io(p, 0.86, 0.96)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">{text}</Txt></In>
)

// ---------- scenes ----------

function Title({ p }: Frame) {
  return (
    <g>
      <In t={io(p, 0, 0.15)}><Txt x={480} y={130} size={18} tone="accent" anchor="middle" mono>A RAG build log · six versions · real outputs</Txt></In>
      <In t={io(p, 0.05, 0.25)}>
        <Txt x={480} y={200} size={44} anchor="middle" weight={650}>I built a mentor that only</Txt>
        <Txt x={480} y={256} size={44} anchor="middle" weight={650}>answers from my notes</Txt>
      </In>
      <In t={io(p, 0.25, 0.4)}><Txt x={480} y={330} size={21} tone="muted" anchor="middle">llama3.2 1B + nomic-embed-text, running locally on Ollama</Txt></In>
      <In t={io(p, 0.35, 0.5)}><Txt x={480} y={368} size={21} tone="muted" anchor="middle">No GPU · no API key · 40,848 words of my BITS class notes</Txt></In>
      <In t={io(p, 0.5, 0.65)}><Txt x={480} y={440} size={17} tone="accent" anchor="middle">It broke four different ways before it got honest.</Txt></In>
    </g>
  )
}

function Problem({ p }: Frame) {
  return (
    <g>
      <SceneHead p={p} kicker="The problem" title="Ask a 1B model about your own course" />
      <In t={io(p, 0.05, 0.18)}><Card x={48} y={110} w={420} h={78} who="ME" tone="b" text="Should I start with agentic RAG for my project?" /></In>
      <In t={io(p, 0.18, 0.32)}>
        <Card x={48} y={202} w={420} h={170} who="PLAIN LLAMA 3.2 1B" tone="d"
          text="It's generally recommended to start with a more neutral or agnostic approach, such as a mixed-methods or agnostic RAG (Relative Advantage Grid) design. …" />
      </In>
      <Stamp x={300} y={398} text="RAG = Relative Advantage Grid?" tone="d" t={io(p, 0.34, 0.42)} />
      <In t={io(p, 0.45, 0.58)}><Card x={492} y={110} w={420} h={100} who="ME" tone="b" text="Is the NLP Applications mid-sem open book, and what kind of questions should I practise?" /></In>
      <In t={io(p, 0.58, 0.72)}>
        <Card x={492} y={224} w={420} h={148} who="PLAIN LLAMA 3.2 1B" tone="d"
          text="I'm not aware of any specific information … Focus on areas where you need improvement, such as data structures, algorithms, or programming languages." />
      </In>
      <Stamp x={700} y={398} text="generic filler" tone="d" t={io(p, 0.74, 0.8)} />
      <Takeaway p={p} text="It has never seen my course, so it fills the gap with confident filler." />
    </g>
  )
}

function Pipeline({ p }: Frame) {
  const top = [
    { x: 48, label: 'My notes', sub: '6 sessions · 40,848 words', tone: 'a' as Tone },
    { x: 348, label: 'Chunks', sub: 'split at headings, ≤120 words', tone: 'a' as Tone },
    { x: 648, label: 'Vector index', sub: 'nomic-embed-text, cached', tone: 'a' as Tone },
  ]
  const bot = [
    { x: 48, label: 'Question', sub: 'from the student', tone: 'b' as Tone },
    { x: 278, label: 'Top 4 chunks', sub: 'cosine similarity', tone: 'b' as Tone },
    { x: 508, label: '1B LLM', sub: 'reads numbered notes', tone: 'b' as Tone },
    { x: 738, label: 'Answer + [n]', sub: 'cites the note', tone: 'c' as Tone },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="The idea" title="RAG: look it up in my notes before answering" />
      <In t={io(p, 0.03, 0.12)}><Txt x={48} y={118} size={14} tone="muted" mono>ONCE, AT INDEX TIME</Txt></In>
      {top.map((b, i) => (
        <In key={b.label} t={stagger(p, i, 3, 0.05, 0.35, 0.5)}><Box x={b.x} y={135} w={264} h={80} label={b.label} sub={b.sub} tone={b.tone} size={21} /></In>
      ))}
      <Arrow x1={312} y1={175} x2={346} y2={175} draw={io(p, 0.15, 0.22)} />
      <Arrow x1={612} y1={175} x2={646} y2={175} draw={io(p, 0.27, 0.34)} />
      <In t={io(p, 0.38, 0.45)}><Txt x={48} y={278} size={14} tone="muted" mono>EVERY QUESTION</Txt></In>
      {bot.map((b, i) => (
        <In key={b.label} t={stagger(p, i, 4, 0.4, 0.75, 0.5)}><Box x={b.x} y={295} w={174} h={84} label={b.label} sub={b.sub} tone={b.tone} size={19} /></In>
      ))}
      {[222, 452, 682].map((x, i) => <Arrow key={x} x1={x} y1={337} x2={x + 54} y2={337} draw={io(p, 0.5 + i * 0.08, 0.56 + i * 0.08)} />)}
      <Arrow x1={780} y1={217} x2={380} y2={292} draw={io(p, 0.55, 0.65)} tone="accent" dashed />
      <In t={io(p, 0.62, 0.7)}><Txt x={600} y={248} size={14} tone="accent" mono>same embedding model for both</Txt></In>
      <In t={io(p, 0.72, 0.82)}><Txt x={480} y={430} size={18} anchor="middle">Prompt rule: answer only from the notes, cite every fact, else say “Not in your notes.”</Txt></In>
      <Takeaway p={p} text="The model stops recalling and starts reading." />
    </g>
  )
}

function V1({ p }: Frame) {
  const hits = [
    { s: '0.772', src: 'Session 05 › exam hints' },
    { s: '0.768', src: 'Session 01 › exam hints' },
    { s: '0.747', src: 'README › session notes' },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Version 1" title="Retrieval worked. The model still made things up." />
      <In t={io(p, 0.05, 0.15)}><Txt x={48} y={125} size={17} weight={600} tone="c">Q1: exam format → top matches</Txt></In>
      {hits.map((h, i) => (
        <In key={h.s} t={stagger(p, i, 3, 0.1, 0.3, 0.5)}>
          <Txt x={48} y={162 + i * 34} size={17} mono tone="c">{h.s}</Txt>
          <Txt x={120} y={162 + i * 34} size={17}>{h.src}</Txt>
        </In>
      ))}
      <In t={io(p, 0.3, 0.38)}><Txt x={48} y={280} size={16} tone="muted">The right notes came back.</Txt></In>

      <In t={io(p, 0.38, 0.48)}><Card x={480} y={110} w={432} h={78} who="ME · Q3 (not in my notes)" tone="b" text="When is the NLP Applications assignment 2 due?" /></In>
      <In t={io(p, 0.46, 0.56)}>
        <Txt x={496} y={214} size={16} tone="muted">best match: <tspan fill="var(--pv-d)" className="pv-mono">0.668</tspan> (README)</Txt>
        <Txt x={496} y={240} size={16} tone="muted">my cutoff: <tspan className="pv-mono">0.55</tspan>, so it went through</Txt>
      </In>
      <In t={io(p, 0.56, 0.68)}><Card x={480} y={262} w={432} h={86} who="RAG MENTOR v1" tone="d" text="The NLP Applications assignment 2 is due in two weeks." size={18} /></In>
      <Stamp x={800} y={380} text="INVENTED" tone="d" t={io(p, 0.7, 0.78)} />
      <In t={io(p, 0.74, 0.84)}><Txt x={48} y={420} size={19} weight={600}>Weak context in, confident answer out.</Txt></In>
      <Takeaway p={p} text="RAG on its own does not stop hallucination." />
    </g>
  )
}

function Gate({ p }: Frame) {
  // real top-1 retrieval scores from runs/v4 (on-topic) and runs/v2 (off-topic)
  const x0 = 100, x1 = 860, lo = 0.6, hi = 0.82
  const X = (v: number) => x0 + ((v - lo) / (hi - lo)) * (x1 - x0)
  const on = [{ v: 0.772, l: 'Q1' }, { v: 0.787, l: 'Q2' }, { v: 0.791, l: 'Q4' }]
  const off = { v: 0.673, l: 'Q3' }
  return (
    <g>
      <SceneHead p={p} kicker="Fix 1" title="A cutoff calibrated on my own scores" />
      <In t={io(p, 0.05, 0.15)}>
        <line x1={x0} y1={260} x2={x1} y2={260} stroke="var(--pv-rule)" strokeWidth={2} />
        {[0.6, 0.65, 0.7, 0.75, 0.8].map(v => <Txt key={v} x={X(v)} y={284} size={14} anchor="middle" tone="muted" mono>{v.toFixed(2)}</Txt>)}
        <Txt x={480} y={312} size={14} anchor="middle" tone="muted">best retrieval score (cosine) per question</Txt>
      </In>
      {on.map((d, i) => (
        <In key={d.l} t={stagger(p, i, 3, 0.15, 0.35, 0.5)}>
          <circle cx={X(d.v)} cy={260} r={9} fill="var(--pv-c)" />
          <Txt x={X(d.v)} y={228 - i * 26} size={15} anchor="middle" tone="c" mono>{d.l} {d.v.toFixed(3)}</Txt>
        </In>
      ))}
      <In t={io(p, 0.35, 0.42)}>
        <circle cx={X(off.v)} cy={260} r={9} fill="var(--pv-d)" />
        <Txt x={X(off.v)} y={228} size={15} anchor="middle" tone="d" mono>Q3 {off.v.toFixed(3)}</Txt>
        <Txt x={X(off.v)} y={150} size={14} anchor="middle" tone="d">not in my notes</Txt>
      </In>
      <In t={io(p, 0.45, 0.55)}>
        <line x1={X(0.72)} y1={130} x2={X(0.72)} y2={300} stroke="var(--pv-accent)" strokeWidth={3} strokeDasharray="7 5" />
        <Txt x={X(0.72) + 8} y={140} size={15} tone="accent" mono>new cutoff 0.72</Txt>
      </In>
      <In t={io(p, 0.62, 0.74)}><Card x={180} y={350} w={600} h={86} who="RAG MENTOR v2 · Q3" tone="c" text="Not in your notes. Closest match scored only 0.67, so I won't guess." size={18} /></In>
      <In t={io(p, 0.76, 0.84)}><Txt x={480} y={462} size={15} anchor="middle" tone="muted">The check runs in code, before the model sees anything.</Txt></In>
      <Takeaway p={p} text="Pick the threshold from your own data, not a default." />
    </g>
  )
}

function Flip({ p }: Frame) {
  return (
    <g>
      <SceneHead p={p} kicker="Version 2 · new failure" title="Every word was in my notes. The fact was flipped." />
      <In t={io(p, 0.05, 0.16)}><Card x={48} y={110} w={420} h={78} who="ME · Q1" tone="b" text="Is the NLP Applications mid-sem open book?" /></In>
      <In t={io(p, 0.16, 0.3)}>
        <Card x={48} y={202} w={420} h={124} who="RAG MENTOR v2" tone="d"
          text="[1] Yes, the NLP Applications mid-sem is open book, and you should practise numericals on evaluation measures …" />
      </In>
      <In t={io(p, 0.32, 0.46)}>
        <Card x={492} y={110} w={420} h={110} who="MY NOTES · Session 01 › exam hints" tone="c"
          text="Mid-sem is closed book (30%), end-sem is open book (35%)." size={18} />
      </In>
      <In t={io(p, 0.5, 0.62)}>
        <Box x={492} y={240} w={420} h={96} tone="accent" fill={0.06} />
        <Txt x={508} y={262} size={13} tone="accent" mono>MY GROUNDING CHECK (word overlap)</Txt>
        <Txt x={508} y={292} size={16}>“mid-sem” ✓  “open” ✓  “book” ✓  “numericals” ✓</Txt>
        <Txt x={508} y={318} size={16} tone="muted">→ passed</Txt>
      </In>
      <Stamp x={700} y={372} text="PASSED, AND WRONG" tone="d" t={io(p, 0.64, 0.72)} />
      <In t={io(p, 0.74, 0.84)}><Txt x={48} y={420} size={18}>A 1B model mixed up two sentences that sit side by side in the same note.</Txt></In>
      <Takeaway p={p} text="Word overlap can't catch a flipped fact." />
    </g>
  )
}

function Evidence({ p }: Frame) {
  const steps = [
    { h: 'v3 · model quotes, code checks verbatim', b: 'right line, but the explain step misbehaved', mark: '~', tone: 'muted' as Tone },
    { h: 'v5 · model picks a sentence by number', b: 'worse: position bias, it kept picking #2', mark: '✗', tone: 'd' as Tone },
    { h: 'v6 · embeddings pick the top 2 sentences', b: 'code copies them from the notes, no model', mark: '✓', tone: 'c' as Tone },
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Fix 2" title="Let embeddings choose the evidence" />
      {steps.map((s, i) => (
        <In key={s.h} t={stagger(p, i, 3, 0.05, 0.45, 0.5)} dx={-14} dy={0}>
          <Box x={48} y={112 + i * 100} w={400} h={80} tone={s.tone} fill={0.08} />
          <Txt x={66} y={140 + i * 100} size={17} weight={650} tone={s.tone === 'muted' ? 'ink' : s.tone}>{s.h}</Txt>
          <Txt x={66} y={168 + i * 100} size={15} tone="muted">{s.b}</Txt>
          <Txt x={426} y={152 + i * 100} size={22} anchor="end" weight={700} tone={s.tone}>{s.mark}</Txt>
        </In>
      ))}
      <In t={io(p, 0.5, 0.62)}>
        <Box x={472} y={112} w={440} h={280} tone="c" fill={0.06} />
        <Txt x={490} y={136} size={13} tone="c" mono>RAG MENTOR v6 · Q1 “mid-sem open book?”</Txt>
        <Txt x={490} y={170} size={14} tone="muted" mono>EVIDENCE · Session 01 › exam hints</Txt>
        <Para x={490} y={204} w={405} text="“Mid-sem is closed book (30%), end-sem is open book (35%).”" size={19} />
        <Txt x={490} y={272} size={14} tone="muted" mono>HOW</Txt>
        <Para x={490} y={298} w={405} size={15} tone="muted" text="top 2 sentences by similarity, copied from the notes by code" />
      </In>
      <In t={io(p, 0.66, 0.76)}><Txt x={692} y={360} size={20} anchor="middle" tone="c" weight={650}>Closed book. Correct, with its source.</Txt></In>
      <In t={io(p, 0.76, 0.86)}><Txt x={480} y={450} size={17} anchor="middle">The model can't flip a fact it never gets to write. It only phrases the explanation.</Txt></In>
      <Takeaway p={p} text="With a 1B model: embeddings choose, code copies, the model only phrases." />
    </g>
  )
}

function Refusal({ p }: Frame) {
  return (
    <g>
      <SceneHead p={p} kicker="Surprise along the way (v3)" title="The explain step refused my own notes" />
      <In t={io(p, 0.05, 0.18)}>
        <Card x={48} y={110} w={420} h={150} who="1B MODEL · EXPLAIN STEP" tone="d"
          text="I cannot provide information or guidance on NLP Applications mid-sem open book, as it is illegal to use copyrighted material without permission. …" />
      </In>
      <In t={io(p, 0.2, 0.32)}>
        <Txt x={48} y={290} size={16}>grounding check: <tspan fill="var(--pv-d)" className="pv-mono">32% supported</tspan> → dropped</Txt>
        <Txt x={48} y={318} size={15} tone="muted">The guard did its job: the student never saw it.</Txt>
      </In>
      <In t={io(p, 0.38, 0.52)}>
        <Box x={492} y={110} w={420} h={150} tone="accent" fill={0.06} />
        <Txt x={510} y={134} size={13} tone="accent" mono>NEW PROMPT</Txt>
        <Para x={510} y={164} w={390} size={16}
          text="“You rewrite a line from the student's own class notes as a short, clear answer to their question. Keep every fact, number and yes/no exactly as in the line.”" />
      </In>
      <In t={io(p, 0.56, 0.7)}>
        <Card x={492} y={280} w={420} h={130} who="SAME MODEL · Q2, AFTER" tone="c"
          text="In RAGAS, a correct answer can still get faithfulness 0 because the LLM … answers correctly from memory …" />
        <Txt x={510} y={436} size={15} tone="c" mono>71% supported → kept</Txt>
      </In>
      <Takeaway p={p} text="Framing mattered: “my own notes”, one line, keep every fact." />
    </g>
  )
}

function Guard({ p }: Frame) {
  return (
    <g>
      <SceneHead p={p} kicker="The guard's best moment" title="The model gave the opposite advice. Code blocked it." />
      <In t={io(p, 0.04, 0.14)}><Card x={48} y={110} w={420} h={78} who="ME · Q4" tone="b" text="Should I start with agentic RAG for my project?" /></In>
      <In t={io(p, 0.14, 0.28)}>
        <Card x={48} y={202} w={420} h={170} who="EVIDENCE · Session 03 › 4. Agentic RAG" tone="c"
          text="Her one-line rule: naive first → graph if you need relationships → agentic only if nothing else gives good results." size={18} />
      </In>
      <In t={io(p, 0.34, 0.48)}>
        <Card x={492} y={110} w={420} h={110} who="1B MODEL · DRAFT EXPLANATION" tone="d"
          text="You should start with agentic RAG for your project…" size={18} />
      </In>
      <In t={io(p, 0.5, 0.62)}>
        <Box x={492} y={240} w={420} h={90} tone="accent" fill={0.06} />
        <Txt x={510} y={264} size={13} tone="accent" mono>GROUNDING GUARD (vs the evidence only)</Txt>
        <Txt x={510} y={296} size={17}>supported: <tspan fill="var(--pv-d)" className="pv-mono">39%</tspan>   needed: <tspan className="pv-mono">60%</tspan></Txt>
      </In>
      <Stamp x={800} y={362} text="BLOCKED" tone="d" t={io(p, 0.64, 0.72)} />
      <In t={io(p, 0.72, 0.84)}><Txt x={48} y={420} size={18}>The student only sees the professor's rule from the notes, and a note that the explanation was dropped.</Txt></In>
      <Takeaway p={p} text="The prompt said “only from the notes”. The if-statement is what enforced it." />
    </g>
  )
}

// Marks from runs/ (plain, v1) and runs/final/ (v6). See rag-mentor-demo/README.md for the version table.
const ROWS: { q: string; cells: [string, string][] }[] = [
  { q: 'Q1  Is mid-sem open book?', cells: [['✗', 'generic tips'], ['~', 'pasted the note'], ['✓', 'closed book, quoted']] },
  { q: 'Q2  Why faithfulness 0?', cells: [['✗', 'made up'], ['✗', 'garbled'], ['✓', 'right rule, quoted']] },
  { q: 'Q3  Assignment 2 due? *', cells: [['✓', '“not aware”'], ['✗', '“two weeks”'], ['✓', 'Not in your notes']] },
  { q: 'Q4  Start with agentic RAG?', cells: [['✗', 'Relative Adv. Grid'], ['–', 'not run'], ['✓', 'bad advice blocked']] },
]
const markTone = (m: string): Tone => (m === '✓' ? 'c' : m === '✗' ? 'd' : 'muted')

function Scoreboard({ p }: Frame) {
  const cx = [330, 540, 750]
  return (
    <g>
      <SceneHead p={p} kicker="Scoreboard" title="Four questions, three versions" />
      <In t={io(p, 0.04, 0.12)}>
        {['plain 1B', 'RAG v1', 'RAG final'].map((h, i) => <Txt key={h} x={cx[i]} y={122} size={17} anchor="middle" weight={650} tone={i === 2 ? 'accent' : 'ink'}>{h}</Txt>)}
        <line x1={48} y1={140} x2={912} y2={140} stroke="var(--pv-rule)" />
      </In>
      {ROWS.map((r, i) => (
        <In key={r.q} t={stagger(p, i, 4, 0.1, 0.7, 0.5)}>
          <Txt x={48} y={180 + i * 70} size={16}>{r.q}</Txt>
          {r.cells.map(([m, note], j) => (
            <g key={j}>
              <Txt x={cx[j] - 80} y={180 + i * 70} size={22} tone={markTone(m)} weight={700}>{m}</Txt>
              <Txt x={cx[j] - 56} y={181 + i * 70} size={14} tone="muted">{note}</Txt>
            </g>
          ))}
        </In>
      ))}
      <In t={io(p, 0.72, 0.8)}><Txt x={48} y={460} size={14} tone="muted">* Q3 is not in my notes, so “not aware” is the right answer. “~” = right facts, but no real answer.</Txt></In>
      <Takeaway p={p} text="Right evidence on all four, nothing invented. The guard still drops many explanations." />
    </g>
  )
}

function UseCase({ p }: Frame) {
  const checks = [
    ['Says “Not in your notes”', 'instead of guessing a due date'],
    ['Shows the source line and session', 'so I can check it in five seconds'],
    ['Never shows a claim its own check can’t back', 'drops it and says so'],
    ['Runs offline on a laptop', 'my exam-prep notes never leave the machine'],
  ]
  return (
    <g>
      <SceneHead p={p} kicker="The mentor use case" title="What a study mentor must do (and a plain LLM can't)" />
      {checks.map(([h, b], i) => (
        <In key={h} t={stagger(p, i, 4, 0.08, 0.6, 0.5)} dx={-14} dy={0}>
          <circle cx={70} cy={140 + i * 82} r={15} fill="var(--pv-c)" fillOpacity={0.2} stroke="var(--pv-c)" strokeWidth={2} />
          <Txt x={70} y={141 + i * 82} size={17} tone="c" anchor="middle" weight={700}>✓</Txt>
          <Txt x={102} y={132 + i * 82} size={20} weight={600}>{h}</Txt>
          <Txt x={102} y={160 + i * 82} size={15} tone="muted">{b}</Txt>
        </In>
      ))}
      <In t={io(p, 0.62, 0.74)}>
        <Box x={600} y={120} w={312} h={250} tone="b" fill={0.06} />
        <Txt x={618} y={146} size={13} tone="b" mono>NEXT VERSION</Txt>
        <Txt x={618} y={184} size={16}>· keep more explanations:</Txt>
        <Txt x={630} y={208} size={16}>a 3B model when RAM allows</Txt>
        <Txt x={618} y={248} size={16}>· score it with RAGAS</Txt>
        <Txt x={630} y={272} size={16}>faithfulness</Txt>
        <Txt x={618} y={312} size={16}>· Socratic mode: hint first,</Txt>
        <Txt x={630} y={336} size={16}>answer on request</Txt>
      </In>
      <Takeaway p={p} text="An honest “I don't know” is a feature, not a failure." />
    </g>
  )
}

function Takeaways({ p }: Frame) {
  const items = [
    ['Gate retrieval', 'calibrate the cutoff on your own scores'],
    ['Show verbatim evidence', 'copied from the notes by code, never written by the model'],
    ['Guards in code, not just prompts', 'a 1B model ignores rules; an if-statement doesn’t'],
    ['Small model + good engineering', 'beats a bare model guessing'],
  ]
  return (
    <g>
      <SceneHead p={p} kicker="Takeaways" title="What I'd tell anyone building RAG" />
      {items.map(([h, b], i) => (
        <In key={h} t={stagger(p, i, 4, 0.06, 0.55, 0.5)}>
          <Txt x={60} y={140 + i * 70} size={26} tone="accent" weight={700} mono>{i + 1}</Txt>
          <Txt x={100} y={132 + i * 70} size={21} weight={600}>{h}</Txt>
          <Txt x={100} y={160 + i * 70} size={16} tone="muted">{b}</Txt>
        </In>
      ))}
      <In t={io(p, 0.62, 0.74)}>
        <Box x={180} y={420} w={600} h={64} tone="accent" fill={0.12} />
        <Txt x={480} y={452} size={21} anchor="middle" weight={650}>Script in the first comment · works on any Markdown notes</Txt>
      </In>
    </g>
  )
}

// ---------- module ----------

const scenes: Scene[] = [
  { title: 'Title', View: Title, ms: 7000, say: 'I built a study mentor that only answers from my own class notes. A one-billion-parameter model on my laptop, no GPU and no API key. It broke four different ways before it got honest.' },
  { title: 'The problem', View: Problem, say: 'First, the bare model. I asked whether to start with agentic RAG, and it told me RAG means Relative Advantage Grid. I asked about my mid-sem, and it told me to practise data structures. It has never seen my course.' },
  { title: 'The idea', View: Pipeline, say: 'Retrieval augmented generation. Split my notes into chunks at each heading and embed them once. For every question, embed it with the same model, take the four closest chunks, and ask the model to answer only from those, with citations.' },
  { title: 'Version 1', View: V1, say: 'Retrieval worked: the exam-hint notes came back with scores around 0.77. But I asked when assignment 2 is due, which is not in my notes. The best match was only 0.67, my cutoff was 0.55, and the model said: due in two weeks. Invented.' },
  { title: 'Fix 1: a calibrated gate', View: Gate, say: 'So I looked at my own scores. Questions my notes cover scored 0.77 to 0.79. The one they do not cover scored 0.67. A cutoff at 0.72, checked in code, now answers: not in your notes, I will not guess.' },
  { title: 'Version 2: a flipped fact', View: Flip, say: 'Then a quieter bug. Is the mid-sem open book? Version 2 said yes. My notes say mid-sem is closed book and end-sem is open book. My word-overlap check passed it, because every word was in the notes. Only the fact was flipped.' },
  { title: 'Fix 2: evidence first', View: Evidence, say: 'Fix two took three tries. Version 3 made the model quote a sentence and code check it word for word. Version 5 let the model pick a sentence by number, and it kept picking number two. Version 6 lets embeddings pick the two closest sentences, and code copies them. Closed book, with its source.' },
  { title: 'The refusal', View: Refusal, say: 'A surprise along the way. Asked to explain the line, the model refused, saying it would be illegal to use copyrighted material. The grounding guard dropped it. Rewording the prompt as: rewrite a line from the student\'s own notes, fixed it.' },
  { title: 'The guard', View: Guard, say: 'The best moment. I asked whether to start with agentic RAG. The evidence was the professor\'s rule: naive first, agentic only if nothing else works. The model\'s draft said: start with agentic RAG. Only 39 percent of it was supported, below my 60 percent bar, so code blocked it.' },
  { title: 'Scoreboard', View: Scoreboard, say: 'The scoreboard. The bare model and version 1 both invented answers. The final version has the right evidence on all four questions and invents nothing. The guard still drops a lot of explanations, and that is the next fix.' },
  { title: 'The mentor use case', View: UseCase, say: 'This is what a study mentor needs. Say not in your notes instead of guessing. Show the source line. Drop any claim its own check cannot back. And run offline, so my notes never leave the laptop.' },
  { title: 'Takeaways', View: Takeaways, say: 'Four takeaways. Set the retrieval gate from your own scores. Show evidence copied straight from the notes. Put guards in code, not only in prompts. And a small model with good engineering beats a bare model guessing. The script is in the first comment.' },
]

export const deck = { title: 'I built a mentor that only answers from my notes', subtitle: 'A RAG build log, scene by scene', scenes, foot: 'attentionisallyouneed.in · a RAG mentor build log' }

export const figures: PaperModule['figures'] = {}
