// Runs after `vite build`. Search engines and link previews read the HTML a URL returns before any
// JavaScript runs, and a single-page app returns the same HTML everywhere. This writes a real page
// for the lab and each lab piece (own title, description, text), plus robots.txt and sitemap.xml.
// nginx finds dist/lab/<slug>/index.html through `try_files $uri $uri/`; React then takes over #root.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'

const SITE = 'https://attentionisallyouneed.in'
const shell = readFileSync('dist/index.html', 'utf8')
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

function swap(html, pattern, value) {
  if (!pattern.test(html)) throw new Error(`index.html no longer matches ${pattern}`)
  return html.replace(pattern, () => value)
}

function page(path, { title, description, image, body, data }) {
  const url = SITE + path, json = data && JSON.stringify(data).replace(/</g, '\\u003c')
  const head = [
    `<title>${esc(title)}</title>`,
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${SITE + image}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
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

const posts = readdirSync('src/content/blog').filter(f => f.endsWith('.md')).map(f => ({
  path: `/blog/${f.slice(0, -3)}`, date: readFileSync('src/content/blog/' + f, 'utf8').match(/^date:\s*(\d{4}-\d\d-\d\d)/m)?.[1],
}))
const urls = [...['/', '/projects', '/blog', '/learn', '/epoch', '/formsdone/', '/lab/'].map(path => ({ path })), ...pieces.map(p => ({ path: `/lab/${p.slug}/`, date: p.date })), ...posts]
writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${SITE}${u.path}</loc>${u.date ? `<lastmod>${u.date}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`)
writeFileSync('dist/robots.txt', `User-agent: *\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n`)
console.log(`seo: ${pieces.length + 1} lab pages, ${urls.length} sitemap urls`)
