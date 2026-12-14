import { useEffect } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { posts, formatDate } from '../lib/posts'
import { Reveal, WordsIn } from '../components/Motion'
import { profile } from '../data/resume'
import NotFound from './NotFound'
import Embed from '../components/paper/Embed'

type MdNode = { children?: { tagName?: string; properties?: { className?: string[] }; children?: { value?: string }[] }[] }

// ```presentation and ```figure <name> fences become paper animations (see components/paper/Embed.tsx).
const withEmbeds = (slug: string): Components => ({
  pre({ node, children, ...rest }) {
    const code = (node as MdNode | undefined)?.children?.[0]
    const lang = code?.properties?.className?.find(c => c.startsWith('language-'))?.slice(9)
    const text = (code?.children?.[0]?.value ?? '').trim()
    if (lang === 'presentation') return <Embed slug={slug} kind="presentation" />
    if (lang === 'figure') return <Embed slug={slug} kind="figure" name={text} />
    return <pre {...rest}>{children}</pre>
  },
})

export default function Post() {
  const { slug } = useParams()
  const post = posts.find(p => p.slug === slug)

  useEffect(() => { if (post) document.title = `${post.title} | Ravi Raj Ladha` }, [post])
  // The LLD posts moved into the Learn section.
  const moved = slug?.match(/^lld-(0\d)-(.+)$/)
  if (!post && moved) return <Navigate to={`/learn/lld/04-from-my-projects/${moved[1]}-${moved[2]}`} replace />
  if (!post) return <NotFound />

  return (
    <main className="article">
      <p className="back"><Link to="/blog">← All writing</Link></p>
      <WordsIn text={post.title} />
      <p className="meta">{formatDate(post.date)} · {post.tag} · {post.minutes} min read · {profile.name}</p>
      <Reveal className="prose">
        <Markdown remarkPlugins={[remarkGfm]} components={withEmbeds(post.slug)}>{post.body}</Markdown>
      </Reveal>
      <hr />
      <p className="muted">If this helped, pass it on to someone who's stuck on the same problem. Questions and corrections are welcome: <a href={`mailto:${profile.email}`}>{profile.email}</a>.</p>
      <p className="back"><Link to="/blog">← All writing</Link></p>
    </main>
  )
}
