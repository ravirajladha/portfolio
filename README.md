# attentionisallyouneed.in

Portfolio and blog of Ravi Raj Ladha: a React + Vite + TypeScript single-page app.

[![CI](https://github.com/ravirajladha/portfolio/actions/workflows/ci.yml/badge.svg)](https://github.com/ravirajladha/portfolio/actions/workflows/ci.yml)

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173
```

## Edit content

- **Résumé content** (experience, sectors, skills, AI/ML, "Now" feed): `src/data/resume.ts`
- **Learn courses** (LLD now, HLD next): Markdown folders in `src/content/learn/<track>/<NN-section>/`; how to write a lesson is in `docs/learn-style.md`
- **Blog posts**: add a Markdown file to `src/content/blog/` with the front-matter shown in `src/lib/posts.ts`
- **Daily digests** (`/daily`): one JSON file per day in `src/content/digest/`; see `docs/digest-guide.md`
- **Lab pieces**: one HTML file, one JSON file and a poster per piece; rules in `docs/lab-guide.md`, check with `npm run check:lab`
- **Résumé PDF**: replace `public/Resume_Ravi_Raj_Ladha.pdf`
- **Styles**: `src/styles.css` · **Animations**: `src/components/Motion.tsx`

## Visitor stats

The private page `/admin` shows visits, reading time, sources, countries, clicks and messages. Select a section or a page there for its trend, how long people stayed, how far they scrolled, and where they came from and went next. A digest story counts as read after 12 seconds on it. `src/lib/track.ts` sends the data, `server/app.py` stores and reports it. No cookies and no raw IP addresses.

- To name where a link was shared, add `?utm_source=whatsapp` (or any short name) to it.
- A lab piece can report an action with `parent.postMessage({ lab: 'tour started' }, location.origin)`.
- Tests: `cd server && .venv/Scripts/python -m pytest`

## Deploy

```bash
bash scripts/deploy.sh --dry-run   # build, upload, and list what would change on the server
bash scripts/deploy.sh             # the same, then back up the live site and publish
```

Nginx serves `/var/www/resume` with `try_files $uri $uri/ /index.html;` so client-side routes like `/blog/<slug>` work on refresh.
