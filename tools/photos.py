"""Crop the couple's photos for the windows and give each one a soft depth map.

    python tools/photos.py <assets/world> [debug_dir]

<name>.webp     RGB photo
<name>_d.webp   depth, white = near: people in front, ground sloping back to the scenery
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parent.parent / 'assets'
out = Path(sys.argv[1])
dbg = Path(sys.argv[2]) if len(sys.argv) > 2 else None
WIN = .92 / 1.10
# crop centre x, top, bottom (fractions, may run past the edge) · person boxes · horizon, ground depth
# also: ellipses (cx, cy, rx, ry in the finished crop) for heads the cut-out misses
P = {
    'dublin': dict(cx=.435, y=(-.02, 1.0), who=[(.275, .16, .60, .995)], hor=.50, near=.55),
    'guinness': dict(cx=.545, y=(-.055, 1.0), who=[(.305, .005, .765, .999)], hor=.95, near=.25, also=[(.565, .135, .098, .118)]),
    'hot-chocolate': dict(cx=.485, y=(0, 1.0), who=[(.205, .075, .735, .999)], hor=.55, near=.35),
    'causeway-camera': dict(cx=.545, y=(.04, 1.0), who=[(.475, .41, .625, .975)], hor=.32, near=.75),
    'causeway-kiss': dict(cx=.525, y=(.10, .93), who=[(.462, .385, .565, .60)], hor=.40, near=.95),
    # dark clothes against a dark room: shaped by hand (cx, cy, rx, ry, depth)
    'ring': dict(cx=.5, y=(.035, .968), who=[], hor=.9, near=.3, blobs=[(.40, .60, .30, .40, .80), (.76, .40, .34, .34, .72), (.45, 1.0, .75, .36, .80), (.60, .74, .17, .20, 1.0)]),
    'proposal': dict(cx=.5, y=(0, 1.0), who=[(.265, .415, .70, .90)], hor=.52, near=.8, aspect=1.24 / 1.498),
}
SIZE = {'ring': 960, 'proposal': 1100}


def people(img, boxes):
    h, w = img.shape[:2]
    k = 520 / max(h, w)
    s = cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    sh, sw = s.shape[:2]
    total = np.zeros((sh, sw), np.uint8)
    for x0, y0, x1, y1 in boxes:
        m = np.full((sh, sw), cv2.GC_BGD, np.uint8)
        a, b, c, d = int(x0 * sw), int(y0 * sh), int(x1 * sw), int(y1 * sh)
        m[b:d, a:c] = cv2.GC_PR_FGD
        cx, cy, rx, ry = (a + c) / 2, (b + d) / 2, (c - a) / 2, (d - b) / 2
        yy, xx = np.mgrid[0:sh, 0:sw]
        e = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2
        m[(e < .20) & (m == cv2.GC_PR_FGD)] = cv2.GC_FGD
        m[(e > 1.55) & (m == cv2.GC_PR_FGD)] = cv2.GC_PR_BGD
        cv2.grabCut(s, m, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
        f = ((m == 1) | (m == 3)).astype(np.uint8)
        f = cv2.morphologyEx(f, cv2.MORPH_OPEN, np.ones((3, 3)))
        f = cv2.morphologyEx(f, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
        f = ndi.binary_fill_holes(f).astype(np.uint8)
        n, lab, st, _ = cv2.connectedComponentsWithStats(f)
        if n > 1:
            big = st[1:, 4].max()
            f = np.isin(lab, [i for i in range(1, n) if st[i, 4] > .12 * big]).astype(np.uint8)
        total |= f
    return cv2.resize(total * 255, (w, h), interpolation=cv2.INTER_LINEAR).astype(np.float32) / 255


for name, o in P.items():
    img = cv2.imread(str(ROOT / f'{name}.jpg'))
    h, w = img.shape[:2]
    m = people(img, o['who'])
    # crop, extending the scene where the frame runs past the photo
    asp = o.get('aspect', WIN)
    ya, yb = o['y'][0] * h, o['y'][1] * h
    ch = yb - ya
    cw = ch * asp
    xa = o['cx'] * w - cw / 2
    xa = min(max(xa, 0), max(0, w - cw))
    for fx, fy, rx, ry in o.get('also', ()):
        cv2.ellipse(m, (round(xa + fx * cw), round(ya + fy * ch)), (round(rx * cw), round(ry * ch)), 0, 0, 360, 1.0, -1)
    y = np.linspace(0, 1, h)[:, None]
    ground = np.clip((y - o['hor']) / (1 - o['hor'] + 1e-6), 0, 1) ** 1.1 * o['near']
    if name == 'causeway-kiss':                 # the stack of columns is its own hill
        x = np.linspace(0, 1, w)[None]
        hill = np.clip(1 - np.abs(x - .52) / .46, 0, 1) ** .7
        ground = np.clip((y - (.86 - .46 * hill)) * 5, 0, 1) * (.35 + .6 * np.clip((y - .4) / .6, 0, 1))
    ground = np.repeat(ground, w, 1) if ground.shape[1] == 1 else ground
    base = min(1.0, o['near'] + .35)
    yy, xx = np.mgrid[0:h, 0:w]
    for a, b, rx, ry, z in o.get('blobs', ()):
        e = np.sqrt(((xx / w - a) / rx) ** 2 + ((yy / h - b) / ry) ** 2)
        ground = np.maximum(ground, np.clip((1.12 - e) * 4, 0, 1) * z)
    depth = np.maximum(ground, cv2.dilate(m, np.ones((7, 7))) * base)
    depth = cv2.GaussianBlur(depth.astype(np.float32), (0, 0), max(h, w) * .0085)
    pad = int(max(0, -ya)) + 2
    big = cv2.copyMakeBorder(img, pad, 0, 0, 0, cv2.BORDER_REPLICATE)
    if ya < 0:
        hole = np.zeros(big.shape[:2], np.uint8)
        hole[:pad + 3] = 255
        big = cv2.inpaint(big, hole, 9, cv2.INPAINT_TELEA)
        big[:pad] = cv2.GaussianBlur(big, (0, 0), 6)[:pad]
    dbig = cv2.copyMakeBorder(depth, pad, 0, 0, 0, cv2.BORDER_REPLICATE)
    W = min(SIZE.get(name, 768), int(cw * 1.25))
    H = round(W / asp)
    M = np.float32([[W / cw, 0, -xa * W / cw], [0, H / ch, -(ya + pad) * H / ch]])
    c = cv2.warpAffine(big, M, (W, H), flags=cv2.INTER_AREA if W < cw else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    d = cv2.warpAffine(dbig, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    Image.fromarray(c[..., ::-1]).save(out / f'{name}.webp', quality=84, method=6)
    ds = cv2.resize(d, (192, round(192 / asp)), interpolation=cv2.INTER_AREA)
    Image.fromarray((np.clip(ds, 0, 1) * 255).astype(np.uint8)).save(out / f'{name}_d.webp', quality=88, method=6)
    print(name, (W, H), f"{(out / f'{name}.webp').stat().st_size / 1e3:.0f}k")
    if dbg:
        v = np.hstack([c, cv2.cvtColor((d * 255).astype(np.uint8), cv2.COLOR_GRAY2BGR)])
        cv2.imwrite(str(dbg / f'ph_{name}.jpg'), cv2.resize(v, (560, int(560 * v.shape[0] / v.shape[1]))))
