"""Trace the real SQWIRES banner and the logo's spear into clean artwork.

    python tools/trace.py <out_dir>

sign_c.png   the banner, squared up and redrawn crisp from the venue photo
spear.json   spear outline (tip at x=0, pointing -x), unit = shaft length
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)

# ── banner ──
img = cv2.imread(str(ROOT / 'assets/venue-sign.jpg'))
src = np.float32([[1161, 635], [1974, 551], [1970, 787], [1157, 852]])
W, H = 2400, 600
M = cv2.getPerspectiveTransform(src, np.float32([[0, 0], [W, 0], [W, H], [0, H]]))
flat = cv2.warpPerspective(img, M, (W, H), flags=cv2.INTER_CUBIC)
cv2.imwrite(str(out / 'sign_raw.png'), flat)
lum = cv2.GaussianBlur(flat.astype(np.float32).mean(2), (0, 0), 5)
bg = cv2.GaussianBlur(cv2.dilate(lum, np.ones((151, 151))), (0, 0), 60)
rel = lum / bg
ink = (rel < 0.72).astype(np.uint8)
ink[:24] = ink[-24:] = 0
ink[:, :30] = ink[:, -30:] = 0
n, lab, st, _ = cv2.connectedComponentsWithStats(ink)
keep = np.zeros_like(ink)
for i in range(1, n):
    if st[i, 4] > 6000:
        keep[lab == i] = 1
soft = cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 4)
cs, hier = cv2.findContours((soft > 0.5).astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
S = 2
mask = np.zeros((H * S, W * S), np.uint8)
polys = [cv2.approxPolyDP(c, 2.2, True) * S for c in cs if len(c) > 60]
cv2.fillPoly(mask, polys, 255)
mask = (cv2.GaussianBlur(mask, (0, 0), 3) > 127).astype(np.uint8) * 255
r = 27
inner = cv2.erode(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
aa = lambda m: cv2.GaussianBlur(m.astype(np.float32) / 255, (0, 0), 1.2)[..., None]
cream, green, red = (np.array(c, np.float32) for c in ((233, 222, 196), (38, 62, 56), (150, 42, 34)))
art = cream * (1 - aa(mask)) + green * aa(mask)
art = art * (1 - aa(inner)) + red * aa(inner)
rng = np.random.default_rng(3)
cloth = cv2.GaussianBlur(rng.normal(0, 1, (H * S, W * S)).astype(np.float32), (0, 0), 90)
art *= (1 + 0.012 * cloth / cloth.std())[..., None]
art = np.clip(art, 0, 255).astype(np.uint8)
Image.fromarray(art).resize((1024, 256), Image.LANCZOS).save(out / 'sign_c.png')
print('letters', sum(1 for h in hier[0] if h[3] < 0), 'holes', sum(1 for h in hier[0] if h[3] >= 0))

# ── spear ──
logo = Image.open(ROOT / 'logo-events-400x213.png').convert('RGBA')
a = np.asarray(logo.split()[3].crop((0, 0, 400, 61)).resize((3200, 488), Image.LANCZOS)).astype(np.float32)
m = (cv2.GaussianBlur(a, (0, 0), 3) > 118).astype(np.uint8)
n, lab, st, _ = cv2.connectedComponentsWithStats(m)
m = (lab == 1 + np.argmax(st[1:, 4])).astype(np.uint8)
c, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
c = cv2.approxPolyDP(max(c, key=cv2.contourArea), 1.6, True)[:, 0, :].astype(float)
x0, x1 = c[:, 0].min(), c[:, 0].max()
shaft = m[:, 1600:2800].sum(0).mean()
ys = np.nonzero(m[:, 2000])[0]
cy = ys.mean()
pts = np.stack([(c[:, 0] - x0) / (x1 - x0), (cy - c[:, 1]) / (x1 - x0)], 1)
cv2.imwrite(str(out / 'spear_mask.png'), m * 255)
json.dump({'outline': pts.round(5).tolist(), 'shaft_r': round(float(shaft / 2 / (x1 - x0)), 5)}, open(out / 'spear.json', 'w'))
print('spear pts', len(pts), 'shaft radius', shaft / 2 / (x1 - x0))
