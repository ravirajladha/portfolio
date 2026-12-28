// Runs after `vite build`. Search engines and link previews read the HTML a URL returns before any
// JavaScript runs, and a single-page app returns the same HTML everywhere. This writes a real page
// for the lab, each lab piece and each daily digest (own title, description, text), plus robots.txt and sitemap.xml.
// nginx finds dist/lab/<slug>/index.html through `try_files $uri $uri/`; React then takes over #root.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { longDate, renderDigest } from '../src/digest/render.js'

const SITE = 'https://attentionisallyouneed.in'
const shell = readFileSync('dist/index.html', 'utf8')
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

function swap(html, pattern, value) {
  if (!pattern.test(html)) throw new Error(`index.html no longer matches ${pattern}`)
  return html.replace(pattern, () => value)
}

function page(path, { title, description, image, body, data, type = 'website', extra = '' }) {
  const url = SITE + path, json = data && JSON.stringify(data).replace(/</g, '\\u003c')
  const head = [
    `<title>${esc(title)}</title>`,
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${SITE + image}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    extra,
    json && `<script type="application/ld+json">${json}</script>`,
  ].filter(Boolean).join('\n  ')
  let html = swap(shell, /<title>[^<]*<\/title>/, head)
  html = swap(html, /<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(description)}">`)
  html = swap(html, /<div id="root"><\/div>/, `<div id="root">${body}</div>`)
  mkdirSync('dist' + path, { recursive: true })
  writeFileSync(`dist${path}index.html`, html)
}

page('/formsdone/', {
  title: 'FormsDone: you send the job link, we fill the form',
  description: 'A prototype service for developers who are changing jobs. We fill the long company application forms and send proof. No LinkedIn, Naukri or Gmail password needed.',
  image: '/formsdone.jpg',
  body: '<main class="article"><h1>FormsDone: you send the job link, we fill the form</h1><p>Company career sites ask for the same details every time. FormsDone is a prototype and is not taking orders yet.</p></main>',
})

const pieces = readdirSync('src/content/lab').filter(f => f.endsWith('.json'))
  .map(f => ({ slug: f.slice(0, -5), ...JSON.parse(readFileSync('src/content/lab/' + f, 'utf8')) }))

page('/lab/', {
  title: 'Lab | Ravi Raj Ladha',
  description: 'Small interactive pieces that run free in your browser: ' + pieces.map(p => p.title.toLowerCase()).join(', ') + '.',
  image: '/lab-files/stained-glass.jpg',
  body: `<main class="lab"><h1>The lab</h1><ul>${pieces.map(p => `<li><a href="/lab/${p.slug}/">${esc(p.title)}</a>: ${esc(p.tagline)}</li>`).join('')}</ul></main>`,
})
for (const p of pieces) {
  const description = p.description ?? p.tagline, image = `/lab-files/${p.slug}.jpg`
  page(`/lab/${p.slug}/`, {
    title: p.seoTitle ?? `${p.title} | Ravi Raj Ladha`, description, image,
    body: `<main class="lab lab-piece"><h1>${esc(p.title)}</h1><p>${esc(p.tagline)}</p><p><a href="/lab-files/${p.slug}.html">Open full screen</a></p><p>${esc(p.try)}</p><h2>How it works</h2>${p.how.map(t => `<p>${esc(t)}</p>`).join('')}</main>`,
    data: {
      '@context': 'https://schema.org', '@type': 'WebApplication', name: p.title, description, url: `${SITE}/lab/${p.slug}/`, image: SITE + image,
      applicationCategory: p.category ?? 'DesignApplication', operatingSystem: 'Any', browserRequirements: 'Requires JavaScript and WebGL', isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, author: { '@type': 'Person', name: 'Ravi Raj Ladha', url: SITE + '/' }, datePublished: p.date,
    },
  })
}

// ---------- daily digests ----------
const days = JSON.parse(readFileSync('src/content/digest/index.json', 'utf8'))
const feed = '<link rel="alternate" type="application/rss+xml" title="Daily engineering digest" href="/daily/feed.xml">'
const ravi = { '@type': 'Person', name: 'Ravi Raj Ladha', url: SITE + '/' }
const short = ymd => longDate(ymd).split(', ')[1]

page('/daily/', {
  title: 'Daily engineering digest: system design, AI engineering and code | Ravi Raj Ladha',
  description: 'The day\'s most useful software engineering reads, explained in plain words with a diagram, an interview question and something to try. New every day.',
  image: `/daily-files/${days[0]?.date}.jpg`, extra: feed,
  body: `<main class="daily"><header class="daily-head"><h1>Daily engineering digest</h1><p>The day's most useful engineering reads, explained in plain words. Every story comes with a diagram, an interview question and something to try.</p></header><ol class="daily-days">${days.map(d => `<li><time datetime="${d.date}">${short(d.date)}</time><div><h2><a href="/daily/${d.date}/">${esc(d.title)}</a></h2><p>${esc(d.summary)}</p></div></li>`).join('')}</ol></main>`,
  data: { '@context': 'https://schema.org', '@type': 'Blog', name: 'Daily engineering digest', url: `${SITE}/daily/`, author: ravi, inLanguage: 'en',
    blogPost: days.slice(0, 20).map(d => ({ '@type': 'BlogPosting', headline: d.title, url: `${SITE}/daily/${d.date}/`, datePublished: d.date })) },
})
for (const [i, day] of days.entries()) {
  const d = JSON.parse(readFileSync(`src/content/digest/${day.date}.json`, 'utf8')), path = `/daily/${d.date}/`, image = `/daily-files/${d.date}.jpg`
  d.items.forEach((it, n) => { it.before = day.stories[n].before })
  if (!existsSync('dist' + image) || !existsSync(`dist/daily-files/${d.date}.pdf`)) console.warn(`seo: no PDF or share image for ${d.date}; run npm run digest:files before a deploy`)
  page(path, {
    title: `${d.title} | ${short(d.date)}`, description: d.summary, image, type: 'article',
    extra: `${feed}\n  <meta property="article:published_time" content="${d.date}T07:00:00+05:30">`,
    body: `<main class="daily daily-page"><header class="daily-head"><p><a href="/daily/">Daily digest</a></p><h1>${esc(d.title)}</h1><p>${esc(d.summary)}</p><p class="daily-meta"><time datetime="${d.date}">${longDate(d.date)}</time><span>${d.items.length} stories, ${day.minutes} min</span><a href="/daily-files/${d.date}.pdf">Download PDF</a></p></header><div class="dg">${renderDigest(d)}</div><nav aria-label="More digests">${[days[i + 1], days[i - 1]].filter(Boolean).map(x => `<a href="/daily/${x.date}/">${esc(x.title)}</a>`).join(' ')}</nav></main>`,
    data: [
      { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: d.title, description: d.summary, url: SITE + path, mainEntityOfPage: SITE + path, image: SITE + image, datePublished: `${d.date}T07:00:00+05:30`, author: ravi, inLanguage: 'en',
        isPartOf: { '@type': 'Blog', name: 'Daily engineering digest', url: `${SITE}/daily/` }, keywords: [d.concept?.title, ...d.items.map(x => x.title)].filter(Boolean).join(', '), citation: d.items.map(x => x.url) },
      { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Daily digest', item: `${SITE}/daily/` }, { '@type': 'ListItem', position: 2, name: d.title, item: SITE + path }] },
    ],
  })
}
writeFileSync('dist/daily/feed.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>Daily engineering digest</title><link>${SITE}/daily/</link><description>The day's most useful software engineering reads, explained in plain words.</description><language>en</language>
<atom:link href="${SITE}/daily/feed.xml" rel="self" type="application/rss+xml"/>
${days.slice(0, 30).map(d => `<item><title>${esc(d.title)}</title><link>${SITE}/daily/${d.date}/</link><guid>${SITE}/daily/${d.date}/</guid><pubDate>${new Date(d.date + 'T07:00:00+05:30').toUTCString()}</pubDate><description>${esc(`<p>${esc(d.summary)}</p><ul>${d.stories.map(s => `<li>${esc(s.title)}</li>`).join('')}</ul>`)}</description></item>`).join('\n')}
</channel></rss>
`)

const posts = readdirSync('src/content/blog').filter(f => f.endsWith('.md')).map(f => ({
  path: `/blog/${f.slice(0, -3)}`, date: readFileSync('src/content/blog/' + f, 'utf8').match(/^date:\s*(\d{4}-\d\d-\d\d)/m)?.[1],
}))
const urls = [...['/', '/projects', '/blog', '/learn', '/epoch', '/formsdone/', '/lab/', '/daily/'].map(path => ({ path })), ...pieces.map(p => ({ path: `/lab/${p.slug}/`, date: p.date })), ...days.map(d => ({ path: `/daily/${d.date}/`, date: d.date })), ...posts]
writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${SITE}${u.path}</loc>${u.date ? `<lastmod>${u.date}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`)
writeFileSync('dist/robots.txt', `User-agent: *\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n`)
console.log(`seo: ${pieces.length + 1} lab pages, ${days.length + 1} daily pages, ${urls.length} sitemap urls`)
