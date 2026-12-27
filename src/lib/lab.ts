// Lab pieces. Each one is two files plus a poster:
//   public/lab-files/<slug>.html   the piece itself, self-contained
//   public/lab-files/<slug>.jpg    poster, made by scripts/check-lab.mjs
//   src/content/lab/<slug>.json    the words shown around it
// Adding the files is enough: the gallery, home page and routes pick them up. See docs/lab-guide.md.

export type Piece = { slug: string; title: string; date: string; tagline: string; try: string; how: string[]; tech: string[]; seoTitle?: string; file: string; poster: string }

const files = import.meta.glob('../content/lab/*.json', { import: 'default', eager: true }) as Record<string, Omit<Piece, 'slug' | 'file' | 'poster'>>

export const pieces: Piece[] = Object.entries(files)
  .map(([path, meta]) => {
    const slug = path.split('/').pop()!.replace(/\.json$/, '')
    return { ...meta, slug, file: `/lab-files/${slug}.html`, poster: `/lab-files/${slug}.jpg` }
  })
  .sort((a, b) => b.date.localeCompare(a.date) || b.slug.localeCompare(a.slug))
