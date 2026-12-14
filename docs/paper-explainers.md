# Paper explainers: animated posts for the "10 AI papers" series

Each paper in the series gets its own blog post with (a) a video-like animated presentation and (b) theory sections with inline animated figures. The reference implementation is the Transformer post:

- `src/content/blog/paper-attention-is-all-you-need.md` (the post)
- `src/papers/paper-attention-is-all-you-need.tsx` (its scenes and figures)

Read both before building a new one. Match their depth, tone and quality.

## Decisions (and why)

- **Animations are code, not video files.** Scenes are SVG drawn from one number `p` (0 to 1). They stay sharp at any size, weigh a few KB, and can be paused, scrubbed, stepped and narrated. `scripts/record-paper.mjs` can still export a `.webm` when a file is needed.
- **Deterministic frames.** Nothing animates on its own timer. Every element's position or opacity is a function of `p`, so the player can seek and the screenshot script can capture any frame exactly.
- **Narration is the browser's speech synthesis.** No audio files to host. Captions are on by default, the voice is opt-in.
- **One module per paper, loaded on demand.** `import.meta.glob` lazy-loads `src/papers/<slug>.tsx` only on that post.

## How the pieces fit

| File | Role |
|---|---|
| `src/components/paper/kit.tsx` | types (`Scene`, `Deck`, `Figure`), timing helpers (`io`, `seg`, `stagger`, `stepOf`, `lerp`), SVG primitives (`Txt`, `Box`, `Token`, `Arrow`, `Path`, `Grid`, `Bars`, `Count`, `In`, `SceneHead`, `TitleCard`, `tokenRow`, `softmax`) |
| `src/components/paper/Presentation.tsx` | the player: clock, captions, voice, seek bar, chapters, keyboard, fullscreen |
| `src/components/paper/Embed.tsx` | turns ```` ```presentation ```` and ```` ```figure name ```` fences in Markdown into the player or a looping figure |
| `src/papers.css` | player and figure styles, diagram palette |
| `src/papers/<slug>.tsx` | one paper: `export const deck` and `export const figures` |

The post slug (file name in `src/content/blog/`) must equal the module name in `src/papers/`.

## Writing a scene

```tsx
function Scores({ p }: Frame) {               // p runs 0 -> 1 over the scene
  return (
    <g>
      <SceneHead p={p} kicker="The mechanism" title="Short, specific heading" />
      <In t={io(p, 0.1, 0.3)}><Box x={80} y={140} w={200} h={60} label="Query" tone="b" /></In>
      <Arrow x1={280} y1={170} x2={480} y2={170} draw={io(p, 0.3, 0.45)} />
      <In t={io(p, 0.86, 0.97)}><Txt x={480} y={515} size={18} anchor="middle" tone="muted">One-line takeaway at the bottom.</Txt></In>
    </g>
  )
}
```

Rules that keep scenes readable:

- Canvas is **960 × 540**. Heading at the top-left (SceneHead), content between y ≈ 100 and 490, a one-line takeaway at y ≈ 515.
- Build up in **stages**: things appear in the order the narration mentions them. Hold the finished frame for the last ~10%.
- Minimum text size 13, body 16 to 19. No overlapping text: check the screenshots.
- Colours only through `tone`: `ink`, `muted`, `accent` (gold), and `a`/`b`/`c`/`d` for categories. Never hard-code hex. Both light and dark themes must work.
- Use real numbers from the paper. When an example is made up (scores, attention patterns), say so on screen or in the caption.
- `say` (narration) is 2 to 4 short spoken sentences, in plain words, matching what is on screen. Write numbers so they read well aloud ("28.4 BLEU", "three and a half days").
- A deck has **10 to 14 scenes**: title, the problem, 5 to 8 mechanism scenes, results with real numbers, limits or cost, takeaways.
- Scene views can double as figures: `figures: { 'name': { caption, ms, h: 540, View: SceneView } }`.

## Writing the post

Front matter: `tag: Papers`, `part: N`, `date: 2026-12-14`, honest `minutes`. Structure, as in the reference:

1. Italic series line with arXiv link, then 1 to 2 sentences on why the paper matters
2. ```` ```presentation ````
3. The paper in one paragraph
4. The problem (with a figure)
5. The theory, step by step: numbered subsections, a figure for each key idea, formulas in code blocks, a short runnable code example (NumPy, PyTorch or plain Python; run it before publishing)
6. Results: a table with the paper's real numbers
7. Limits / what came after
8. What it means when you build: concrete engineering consequences
9. Check yourself: 5 to 6 questions, then short answers
10. Series nav line (see below)

Voice: first person where natural, plain words, short sentences, no hype. Write like a senior engineer explaining to a colleague.

## Series order and slugs

| Part | Slug | Paper |
|---|---|---|
| index | `ai-papers-for-software-engineers` | the summary post |
| 1 | `paper-bpe-subword-units` | Neural Machine Translation of Rare Words with Subword Units (BPE) |
| 2 | `paper-attention-is-all-you-need` | Attention Is All You Need |
| 3 | `paper-bert` | BERT |
| 4 | `paper-vision-transformer` | An Image is Worth 16x16 Words (ViT) |
| 5 | `paper-clip` | CLIP |
| 6 | `paper-faiss` | Billion-scale Similarity Search with GPUs (Faiss) |
| 7 | `paper-mixture-of-experts` | Outrageously Large Neural Networks (Sparse MoE) |
| 8 | `paper-knowledge-distillation` | Distilling the Knowledge in a Neural Network |
| 9 | `paper-instructgpt` | Training LMs to Follow Instructions with Human Feedback |
| 10 | `paper-chain-of-thought` | Chain-of-Thought Prompting |

Nav line format: `**Series:** [Index](/blog/ai-papers-for-software-engineers) · ← [Part N-1: Short name](/blog/slug) · [Part N+1: Short name](/blog/slug) →`

## Checking your work

```bash
npx vite --port 5199                                   # dev server (one is enough for everyone)
npx tsc -b                                             # type check
node scripts/shoot-paper.mjs <slug> --at 0.5,1         # PNG per scene in .shots/<slug>/
python scripts/contact-sheet.py .shots/<slug>          # tiles them into sheet.png
node scripts/shoot-paper.mjs <slug> --at 1 --light     # light theme check
```

Look at every sheet. Fix overlaps, clipped text, empty areas and anything that doesn't match the narration.

## Videos

`node scripts/record-paper.mjs <slug>` records the deck in real time to `public/videos/<slug>.webm` (1280×720, captions burned in, no audio) and adds the slug to `src/papers/videos.json`, which makes the player show a "⬇ Video" link. The videos are git-ignored (about 20 MB each). They reach the server through the normal deploy, because Vite copies `public/` into `dist/`. On a fresh clone, re-record them before deploying, or the download links will 404.

Voice-over: the in-page player reads the narration with the browser's speech synthesis. Recorded files have captions only.
