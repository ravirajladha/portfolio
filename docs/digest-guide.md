# Daily digest guide

`/daily` publishes one digest of engineering reads a day. A scheduled Claude task writes it, a person reads it, then it is imported, checked and deployed. Nothing goes live by itself.

| File | Purpose |
|---|---|
| `src/content/digest/<date>.json` | One day. This is the only file to edit |
| `src/digest/render.js`, `digest.css` | Turn that JSON into HTML. The website, the PDF and the scheduled task all use these two |
| `src/pages/Daily.tsx`, `src/lib/digest.ts`, `src/daily.css` | The `/daily` list, search and the frame around a digest |
| `scripts/digest-import.mjs` | Reads the task's `.json` or `.html` files, draws the diagrams, cleans the SVG |
| `scripts/digest-check.mjs` | Stops missing fields, personal wording and unsafe markup |
| `scripts/digest-index.mjs` | Small list of all days; runs before every build |
| `scripts/digest-files.mjs` | PDF and share image per day, in `public/daily-files/` (not in git) |
| `scripts/seo.mjs` | Real HTML page, description, structured data, sitemap and RSS entry per day |

## Add a day

```bash
npm run digest:import -- path/to/digest-2026-12-28.json   # or a folder; --force replaces a day
npm run check:digest -- 2026-12-28
npm run dev                                                # read it at /daily/2026-12-28/
bash scripts/deploy.sh
```

## Rules

- `title`: names two or three topics people search for, up to 75 characters. `summary`: 90 to 165 characters; it is the search description.
- Text is plain, with `code`, **bold**, blank lines and "- " lists. HTML is shown as text, never run.
- Written for any engineer: nothing about the owner's work, studies or projects.
- Own words, a link to every original, and numbers credited to the source. Each page says it is put together with AI.
- A story that an earlier day covered gets an "Also covered on" link, and search shows only its first appearance.
- Tags: `HLD LLD AI-ENG SDE WEB DATA OPS SEC`, named in `render.js`.
- After changing `render.js` or `digest.css`, rebuild the scheduled task's prompt so its files match the site.
- Colours come from the site theme in `src/cinema.css` (`--c-*`). Dark mode is blue-black with an ice-blue accent; do not hard-code colours in `digest.css`.
