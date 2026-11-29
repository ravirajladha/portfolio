# Learn section: how lessons are written

The `/learn` section of attentionisallyouneed.in holds the author's study notes, shared with students. The author is
a full-stack developer (PHP/Laravel, JS/React, 4+ years) learning design and AI/ML. Readers
may be beginners. Lessons must read as the author's own notes: first person ("I"), plain and warm.
Never mention AI assistants, "Claude", "Anthropic" or "generated".

## Folder layout

```
src/content/learn/<track>/_track.md                 track meta (title, summary, status: live | soon)
src/content/learn/<track>/<NN-category>/_category.md category meta (title, summary)
src/content/learn/<track>/<NN-category>/<NN-lesson>.md one lesson
```

URLs: `/learn/<track>/<NN-category>/<NN-lesson>` (folder and file names without `.md`).
Lessons are ordered by their `NN-` prefix. Use lowercase kebab-case slugs.

## Front-matter (one `key: value` per line, no quotes needed, no nested YAML)

```
---
title: Single Responsibility: one reason to change
summary: One or two sentences shown in lists.
minutes: 7
level: Beginner            # Beginner | Intermediate | Advanced
---
```

`_category.md` and `_track.md` only need `title` and `summary` (`_track.md` also `status`).

## Lesson shape (use these H2 headings, in this order)

1. `## In one line`: the whole idea in one sentence.
2. `## A real-world picture`: an everyday analogy (kitchen, post office, Swiggy, cricket, a bank counter).
   Define every new word in one line the first time it appears.
3. `## The problem`: small, realistic "before" code that hurts, and say *why* it hurts.
4. `## The fix`: the "after" code, explained step by step.
5. `## When not to use it`: honest trade-offs; over-engineering is a real failure too.
6. `## Where you've seen it`: a short table mapping the idea to things a web developer knows
   (Laravel, React, Express, Django, Spring, SQL).
7. `## Try it`: one small exercise the reader can do in 15 minutes.
8. `## Interview angle`: a short spoken answer in italics (about one minute), then one follow-up
   question interviewers ask, with a short answer.

Case-study lessons (parking lot, LRU cache...) use instead: `## In one line`, `## Requirements`
(functional + non-functional, and what we deliberately leave out), `## Entities`, `## Class design`
(a text class diagram in a code block), `## Code` (runnable Python), `## Walkthrough`,
`## Extensions interviewers ask for`, `## Interview angle`.

## Code rules

- Python 3.12, standard library only, type hints, dataclasses where natural. Every snippet must
  actually run (run it before saving). Keep snippets short: under about 40 lines each.
- Realistic names (Order, Payment, Notifier), not Foo/Bar.
- GitHub-flavoured Markdown: tables, fenced code with a language tag. No HTML, no images.

## Writing rules

- 700 to 1,200 words. Short paragraphs. Bold the one key phrase per section, not more.
- No em dashes. No hype ("powerful", "game-changer", "seamless"). No emojis.
- Link to related lessons with absolute paths, e.g. `[Open/Closed](/learn/lld/02-solid/02-open-closed)`.

## HLD (high-level design) lessons

HLD lessons are about whole systems, so code matters less and diagrams and numbers matter more.

- Concept lessons use the normal lesson headings, but `## The problem` / `## The fix` become
  `## The problem` (what breaks at scale, with numbers) and `## How it works` (the mechanism, with an
  ASCII diagram in a ```text block). Code is optional: a short Python sketch only where it makes the idea
  concrete (consistent hashing ring, token bucket, retry with backoff).
- Always include rough numbers: requests per second, data size, latency (memory ~100 ns, SSD read
  ~100 us, same-datacenter round trip ~0.5 ms, cross-continent ~150 ms). Show the arithmetic.
- Name real tools as examples (Nginx, Redis, Kafka, PostgreSQL, Cassandra, S3, CloudFront,
  Elasticsearch) without vendor marketing.
- Case-study lessons use: `## In one line`, `## Requirements` (functional, non-functional, out of
  scope), `## Estimates` (back-of-envelope), `## API`, `## Data model`, `## High-level design`
  (ASCII diagram + walkthrough), `## Deep dives` (2-3 hard parts), `## Bottlenecks and trade-offs`,
  `## Interview angle`. 1,200 to 1,800 words.
- Word "course" is not used for the site; say "track" or "notes".
