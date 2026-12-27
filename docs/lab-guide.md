# Lab guide

The lab (`/lab`) holds small interactive pieces. A weekly scheduled Claude task adds one by opening a pull request; people can add them the same way. Nothing goes live until the pull request is merged and the site is deployed.

## What a piece is

| File | Purpose |
|---|---|
| `public/lab-files/<slug>.html` | The piece: one self-contained HTML file |
| `public/lab-files/<slug>.jpg` | Poster, written by the checker |
| `src/content/lab/<slug>.json` | `title`, `date` (YYYY-MM-DD), `tagline`, `try`, `how` (list), `tech` (list). Optional: `seoTitle` and `description` for search results, `category` (a schema.org application category), `maxKB` |

Routes, gallery and home page find the files by themselves. Do not edit other files to add a piece.

## What makes a good one

1. **You make something.** The visitor draws, plays, grows or tunes something and sees a result that is theirs. A thing to only look at is not enough.
2. **It is alive on arrival.** It opens on a finished, beautiful state, never on an empty canvas or a start screen.
3. **There is one real idea inside**, from maths, physics, a craft or computer science, that `how` can explain in three short paragraphs.
4. **It has its own look**, taken from its subject. The kolam is rice flour on a red-oxide floor; the window is a dark stone room beside a light box. Do not reuse another piece's palette, fonts or layout, and do not fall back on a dark page with neon gradients.
5. **It differs from the pieces already here** in subject, medium and gesture. Read their JSON first.

## Rules

- One HTML file under 300 KB (`planetarium` has a larger `maxKB` because it carries a star catalogue and its own font; build it with `tools/build_single.mjs` in its own project, never edit it here). No network requests, CDNs, web fonts, trackers or libraries. System fonts only.
- Works with mouse and touch, at 1200 px and 390 px wide, without scrolling sideways. Buttons at least 40 px high, with visible keyboard focus.
- Honours `prefers-reduced-motion`. Draws only when something changes, or stops when the tab is hidden.
- Sound starts only after the visitor asks for it, at a gentle volume.
- Plain, short labels that say what a control does. British spelling. No emoji.
- Facts about a craft, place or person must be right. If unsure, leave them out.
- Comment the parts that carry the idea, so a reader can learn from the source.
- Worth adding when it suits the piece: a banner mode (`?embed`) and an export, as in `stained-glass.html`.
- `localStorage` keys start with the slug, wrapped in `try`.

## Check it

```bash
npm ci && npx playwright install --with-deps chromium
npm run check:lab -- <slug> --poster
npm run build
```

Then open `.shots/lab-<slug>-desktop.jpg` and `-phone.jpg` and look at them properly. Also drive the piece with Playwright: do the main gesture, use every control, and look at the result. The checker catches errors, network use and overflow. It cannot tell you whether the piece is good.

## Ideas

Pick one, or bring a better one. Strike out a line in the pull request that uses it.

- Block printing: carve a wooden stamp, print a repeat on cloth, overprint colours
- Tanpura: four strings to pluck and tune, with the overtones drawn as they ring
- Marbled paper: drop inks on water, then comb them
- Monsoon window: wipe fog from a pane and watch drops merge and run
- Shadow puppets: cut a leather figure and move it behind a lit cloth
- Weaving: set warp and weft and watch the draft become cloth
- Sand on a drum plate: choose a tone and see the pattern form
- Night garden: grow plants from a few written rules
- Paper cutting: fold, snip, unfold
- Attention, drawn: type a sentence and see which words look at which
