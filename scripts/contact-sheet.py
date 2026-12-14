"""Tile the scene screenshots of one paper into a single contact sheet for quick review.

    python scripts/contact-sheet.py .shots/<slug> [--cols 3]

Reads scene-*.png from the folder and writes sheet.png (and sheet-2.png ... when there are
more than 9 shots), each tile labelled with its file name.
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

folder = Path(sys.argv[1])
cols = int(sys.argv[sys.argv.index('--cols') + 1]) if '--cols' in sys.argv else 3
shots = sorted(folder.glob('scene-*.png'))
if not shots:
    sys.exit(f'no scene-*.png in {folder}')
tile_w = 620
per_sheet = cols * 3
for start in range(0, len(shots), per_sheet):
    batch = shots[start:start + per_sheet]
    tiles = []
    for f in batch:
        im = Image.open(f).convert('RGB')
        im = im.resize((tile_w, round(im.height * tile_w / im.width)))
        tiles.append((f.stem, im))
    th = max(t.height for _, t in tiles) + 24
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * (tile_w + 8), rows * th), (40, 40, 40))
    d = ImageDraw.Draw(sheet)
    for k, (name, im) in enumerate(tiles):
        x, y = (k % cols) * (tile_w + 8), (k // cols) * th
        d.text((x + 4, y + 4), name, fill=(255, 220, 140))
        sheet.paste(im, (x, y + 22))
    n = start // per_sheet + 1
    out = folder / ('sheet.png' if n == 1 else f'sheet-{n}.png')
    sheet.save(out)
    print(out)
