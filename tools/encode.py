"""Compress the surface textures for the web.   python tools/encode.py <tex_dir> <assets/world>"""
import sys
from pathlib import Path

from PIL import Image

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
JOBS = {  # name: (colour width, quality, normal width, quality)
    'brick': (1024, 74, 1024, 72), 'rowlock': (1024, 74, 1024, 70), 'pavers': (1024, 70, 1024, 70), 'asphalt': (512, 50, 1024, 66),
    'timber': (1024, 70, 512, 66), 'floor': (1024, 70, 512, 66), 'ceil': (512, 66, 512, 60), 'sign': (1024, 90, 0, 0),
}
tot = 0
for n, (cw, cq, nw, nq) in JOBS.items():
    for kind, w, q in (('c', cw, cq), ('n', nw, nq)):
        if not w:
            continue
        im = Image.open(src / f'{n}_{kind}.png').convert('RGB')
        if im.width != w:
            im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        f = out / f'{n}_{kind}.webp'
        im.save(f, quality=q, method=6)
        tot += f.stat().st_size
        print(f'{f.name} {im.size} {f.stat().st_size / 1e3:.0f}k')
print(f'total {tot / 1e6:.2f} MB')
