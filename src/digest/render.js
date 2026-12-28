// Turns one day's digest (JSON, see docs/digest-guide.md) into HTML.
// One renderer for everything: the website page, the prerendered page search engines read, the PDF,
// and the scheduled Claude task that writes the digest. No imports and no DOM, so it runs anywhere.

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const inline = s => esc(s).split(/(`[^`]+`)/).map(part => part.length > 2 && part[0] === '`' && part.endsWith('`')
  ? `<code>${part.slice(1, -1)}</code>`
  : part.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')).join('')

/** Paragraphs split by a blank line, "- " or "1. " lines become lists. `code` and **bold** work; HTML is shown as text. */
export function blocks(text) {
  return String(text ?? '').trim().split(/\n{2,}/).filter(Boolean).map(block => {
    const lines = block.split('\n')
    if (lines.every(l => /^- /.test(l))) return `<ul>${lines.map(l => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`
    if (lines.every(l => /^\d+\. /.test(l))) return `<ol>${lines.map(l => `<li>${inline(l.replace(/^\d+\. /, ''))}</li>`).join('')}</ol>`
    return `<p>${inline(lines.join(' '))}</p>`
  }).join('')
}

export const TAGS = { HLD: 'System design', LLD: 'Code design', 'AI-ENG': 'AI engineering', SDE: 'Engineering craft',
  WEB: 'Frontend and mobile', DATA: 'Data and databases', OPS: 'Platform and DevOps', SEC: 'Security' }
const tags = list => list.map(t => `<span class="dg-tag" data-tag="${esc(t)}">${esc(TAGS[t] ?? t)}</span>`).join('')

export const longDate = ymd => {
  const [y, m, d] = ymd.split('-').map(Number)
  const day = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return `${day}, ${d} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1]} ${y}`
}
const host = url => { try { return new URL(url).host.replace(/^www\./, '') } catch { return '' } }
const safeUrl = url => /^https?:\/\//i.test(url ?? '') ? esc(url) : '#'

// A tall narrow diagram next to a wide one would look twice as big, so the width follows the drawing's own size.
const figure = d => d?.svg ? `<figure class="dg-fig"><div class="dg-draw${(d.width || 700) > 2 * (d.height || 400) ? ' dg-wide' : ''}" style="--w:${Math.round(d.width || 700)}px" tabindex="0" role="group" aria-label="Diagram${d.caption ? ': ' + esc(d.caption) : ''}">${d.svg}</div>${d.caption ? `<figcaption>${inline(d.caption)}</figcaption>` : ''}</figure>` : ''

const story = (it, n, open) => `
<article class="dg-story" id="${esc(it.id)}">
  <header>
    <p class="dg-kicker"><span class="dg-n">${n}</span>${tags(it.tags)}</p>
    <h2>${inline(it.title)}</h2>
    <p class="dg-src"><a href="${safeUrl(it.url)}" rel="noopener" target="_blank">${esc(it.source || host(it.url))}</a>${[it.published, it.minutes && `${it.minutes} min original`].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}</p>
  </header>
  <p class="dg-tldr">${inline(it.tldr)}</p>
  <h3>The problem</h3>${blocks(it.problem)}
  <h3>How it works</h3>${blocks(it.how)}
  ${figure(it.diagram)}
  <h3>Worth remembering</h3><ul class="dg-keep">${it.takeaways.map(t => `<li>${inline(t)}</li>`).join('')}</ul>
  <div class="dg-use">
    ${it.question ? `<details class="dg-ask"${open}><summary><span>Interview question</span>${inline(it.question)}</summary>${blocks(it.answer)}</details>` : ''}
    ${it.tryIt ? `<div class="dg-try"><h3>Try it</h3>${blocks(it.tryIt)}</div>` : ''}
  </div>
  <p class="dg-read"><a href="${safeUrl(it.url)}" rel="noopener" target="_blank">Read the original on ${esc(host(it.url))}</a>${it.before ? `<a class="dg-before" href="/daily/${esc(it.before)}/">Also covered on ${esc(longDate(it.before).split(', ')[1])}</a>` : ''}</p>
</article>`

/** @param {any} d digest  @param {{open?: boolean}} [opt] open: show every answer (used for the PDF) */
export function renderDigest(d, opt = {}) {
  const open = opt.open ? ' open' : ''
  const toc = [...d.items.map(it => [it.id, it.title]), ...(d.concept ? [['concept', `Concept: ${d.concept.title}`]] : []), ['revise', 'Three-minute revision']]
  return `
<nav class="dg-toc" aria-label="In this digest"><ol>${toc.map(([id, t], i) => `<li${i >= d.items.length ? ' class="dg-extra"' : ''}><a href="#${esc(id)}">${inline(t)}</a></li>`).join('')}</ol></nav>
<div class="dg-body">
${d.items.map((it, i) => story(it, i + 1, open)).join('')}
${d.concept ? `<section class="dg-concept" id="concept"><p class="dg-kicker">Concept of the day</p><h2>${inline(d.concept.title)}</h2>${blocks(d.concept.body)}${figure(d.concept.diagram)}</section>` : ''}
<section class="dg-cards" id="revise"><h2>Three-minute revision</h2><p>Answer each one in your head, then check.</p>
${d.cards.map(c => `<details${open}><summary>${inline(c.q)}</summary>${blocks(c.a)}</details>`).join('')}</section>
</div>`
}
