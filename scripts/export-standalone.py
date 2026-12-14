"""Build every paper presentation into one self-contained HTML file.

    python scripts/export-standalone.py [slug ...]      (default: all papers)

For each slug: runs the standalone Vite build (vite.standalone.config.ts), then inlines the
JS and CSS into exports/<slug>.html. The file needs no server or internet, so it can be
opened directly, sent as an artifact, or screen-recorded to make a video.
"""
import os
import re
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
slugs = sys.argv[1:] or sorted(p.stem for p in (root / 'src' / 'papers').glob('paper-*.tsx'))
out_dir = root / 'exports'
out_dir.mkdir(exist_ok=True)

for slug in slugs:
    env = dict(os.environ, PAPER=slug)
    subprocess.run('npx vite build --config vite.standalone.config.ts', cwd=root, env=env, shell=True,
                   check=True, stdout=subprocess.DEVNULL)
    dist = root / 'standalone-dist' / slug
    html = (dist / 'index.html').read_text(encoding='utf-8')

    def inline_js(m):
        js = (dist / m.group(1)).read_text(encoding='utf-8').replace('</script', '<\\/script')
        return f'<script type="module">{js}</script>'

    def inline_css(m):
        css = (dist / m.group(1)).read_text(encoding='utf-8')
        return f'<style>{css}</style>'

    html = re.sub(r'<script type="module" crossorigin src="\./(assets/[^"]+\.js)"></script>', inline_js, html)
    html = re.sub(r'<link rel="stylesheet" crossorigin href="\./(assets/[^"]+\.css)">', inline_css, html)
    assert 'assets/' not in html, f'{slug}: something was not inlined'
    target = out_dir / f'{slug}.html'
    target.write_text(html, encoding='utf-8')
    print(f'{target.relative_to(root)}  {target.stat().st_size / 1024:.0f} KB')
