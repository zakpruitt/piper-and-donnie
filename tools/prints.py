"""The small matted prints along the hall's side walls, packed into one picture.

    python tools/prints.py <assets/world>

prints.webp   4 x 3 cells, in the order src/world.js hangs them
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent / 'assets'
CELL, MAT, COLS = (180, 255), 19, 4                 # the frames are 48 x 68 cm
# photo, centre x, centre y, height (fractions of the photo)
PRINTS = [
    ('cathedral', .50, .50, .97), ('causeway-kiss', .515, .52, .50), ('ring', .50, .745, .40), ('cathedral', .50, .295, .30),
    ('hot-chocolate', .47, .50, .98), ('causeway-kiss', .50, .50, 1.0), ('proposal', .47, .665, .56), ('ring', .50, .50, .97),
    ('dublin', .435, .47, .74), ('guinness', .54, .42, .84), ('causeway-camera', .55, .63, .74), ('guinness', .565, .27, .50),
]

w, h = CELL
pw, ph = w - 2 * MAT, h - 2 * MAT
sheet = Image.new('RGB', (w * COLS, h * (len(PRINTS) // COLS)))
for i, (name, cx, cy, k) in enumerate(PRINTS):
    im = Image.open(ROOT / f'{name}.jpg').convert('RGB')
    ch = k * im.height
    cw = ch * pw / ph
    x = min(max(cx * im.width - cw / 2, 0), im.width - cw)
    y = min(max(cy * im.height - ch / 2, 0), im.height - ch)
    im = im.resize((pw, ph), Image.LANCZOS, box=(x, y, x + cw, y + ch)).filter(ImageFilter.UnsharpMask(1, 60, 2))
    cell = Image.new('RGB', CELL, (236, 229, 214))
    ImageDraw.Draw(cell).rectangle((MAT - 2, MAT - 2, w - MAT + 1, h - MAT + 1), fill=(206, 197, 180))      # bevel of the mat
    cell.paste(im, (MAT, MAT))
    sheet.paste(cell, (i % COLS * w, i // COLS * h))
out = Path(sys.argv[1]) / 'prints.webp'
sheet.save(out, quality=82, method=6)
print(sheet.size, f'{out.stat().st_size / 1e3:.0f}k')
