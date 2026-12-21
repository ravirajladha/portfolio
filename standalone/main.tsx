// One paper's presentation as a standalone page (built into a single HTML file by
// scripts/export-standalone.py). The paper module is chosen at build time through the
// '@paper' alias in vite.standalone.config.ts.
import { createRoot } from 'react-dom/client'
import Presentation from '../src/components/paper/Presentation'
import { deck } from '@paper'
import '../src/styles.css'
import '../src/cinema.css'
import '../src/papers.css'
import './standalone.css'

document.title = `${deck.title} · animated explainer`
createRoot(document.getElementById('root')!).render(
  <main className="sa">
    <Presentation deck={deck} />
    <p className="sa-foot">{(deck as { foot?: string }).foot ?? 'attentionisallyouneed.in · 10 AI papers for software engineers'}</p>
  </main>,
)
