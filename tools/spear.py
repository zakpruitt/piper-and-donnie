"""Forge the logo's spear in 3D from its traced outline.

    python tools/spear.py <spear.json> <assets/world>

spear.bin: u32 vertex count, u32 index count, float32 xyz, int8 normal xyz + part id, u16 indices.
Tip at x = 0, butt at x = 1; part 0 = blade, 1 = shaft, 2 = bands, 3 = grip.
"""
import json
import struct
import sys
from pathlib import Path

import cv2
import numpy as np

d = json.load(open(sys.argv[1]))
out = Path(sys.argv[2])
P = np.array(d['outline'])
P = (P + P * (1, 1)) / 2
R = d['shaft_r']
HEAD = .222
V, N, M, I = [], [], [], []


def add(v, n, m, tri):
    b = len(V)
    V.extend(v)
    N.extend(n)
    M.extend([m] * len(v))
    I.extend((np.asarray(tri) + b).ravel().tolist())


# ── head: silhouette raised into a forged, ridged form ──
S = 5200                                      # px per unit
hy = np.abs(P[:, 1]).max() * 1.05
W, H = int(HEAD * S), int(2 * hy * S)
m = np.zeros((H, W + 400), np.uint8)
poly = np.stack([P[:, 0] * S, (hy - P[:, 1]) * S], 1)
cv2.fillPoly(m, [np.round(poly * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
m = np.maximum(m, cv2.flip(m, 0))             # same on both edges, like a real one
m = (cv2.GaussianBlur(m, (0, 0), 3) > 127).astype(np.uint8)
dist = cv2.distanceTransform(m, cv2.DIST_L2, 5) / S
dist = cv2.GaussianBlur(dist, (0, 0), 2.2)
x = np.arange(m.shape[1]) / S
flat = .0165                                  # half thickness
z = flat * (1 - np.exp(-dist / .0105)) + dist * .16
rings = sum(.0016 * np.exp(-((x - c) / .0019) ** 2) for c in (.0705, .0775, .196, .204, .212))
z = np.where(m > 0, z + rings[None] * np.clip(dist / .006, 0, 1), 0)
sock = np.clip((x - .15) / .05, 0, 1)[None]    # body swells into a round socket
yy = (hy - np.arange(H)[:, None] / S)
z = np.maximum(z, sock * np.sqrt(np.clip((R * 1.55) ** 2 - yy ** 2, 0, None)) * (m > 0))

nx, ny = 96, 62
gx = np.linspace(0, HEAD, nx)
gy = np.linspace(-hy, hy, ny)
cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
C = max(cs, key=cv2.contourArea)[:, 0, :].astype(float)
C = np.stack([C[:, 0] / S, hy - C[:, 1] / S], 1)
at = lambda a, px, py: a[np.clip(((hy - py) * S).astype(int), 0, H - 1), np.clip((px * S).astype(int), 0, m.shape[1] - 1)]
X, Y = np.meshgrid(gx, gy)
ins = at(m, X, Y) > 0
cell = [(j, i) for j in range(ny - 1) for i in range(nx - 1) if ins[j:j + 2, i:i + 2].any()]
used = {c for j, i in cell for c in ((j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i))}
ids = {c: k for k, c in enumerate(sorted(used))}
pos = np.array([(X[c], Y[c]) for c in sorted(used)])
inside = np.array([ins[c] for c in sorted(used)])
for k in np.nonzero(~inside)[0]:                # pull the rim onto the outline
    if pos[k, 0] < HEAD - 1e-6:
        pos[k] = C[np.argmin(((C - pos[k]) ** 2).sum(1))]
hz = at(z, pos[:, 0], pos[:, 1]) * inside
gz_y, gz_x = np.gradient(cv2.GaussianBlur(z, (0, 0), 3), 1 / S)
sx, sy = at(gz_x, pos[:, 0], pos[:, 1]), -at(gz_y, pos[:, 0], pos[:, 1])
for s in (1, -1):
    n = np.stack([-sx, -sy, np.full(len(sx), .62)], 1)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    n[:, 2] *= s
    tri = []
    for j, i in cell:
        a, b, c, e = ids[j, i], ids[j, i + 1], ids[j + 1, i + 1], ids[j + 1, i]
        for t in ((a, b, c), (a, c, e)):
            q = pos[list(t)]
            if abs(np.cross(q[1] - q[0], q[2] - q[0])) > 1e-10:
                tri.append(t if s > 0 else t[::-1])
    add(np.column_stack([pos, hz * s]).tolist(), n.tolist(), 0, tri)


# ── shaft, bands, leather grip, butt cap ──
def lathe(prof, part, seg=14):
    pr = np.array(prof, float)
    e = np.diff(pr, axis=0)
    fn = np.stack([-e[:, 1], e[:, 0]], 1)
    fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12
    a = np.linspace(0, 2 * np.pi, seg + 1)
    for k in range(len(pr) - 1):
        n0 = fn[k] + fn[k - 1] if k and fn[k] @ fn[k - 1] > .5 else fn[k]
        n1 = fn[k] + fn[k + 1] if k < len(fn) - 1 and fn[k] @ fn[k + 1] > .5 else fn[k]
        v, n = [], []
        for (px, pr_), nn in ((pr[k], n0), (pr[k + 1], n1)):
            nn = nn / np.linalg.norm(nn)
            for t in a:
                v.append((px, pr_ * np.cos(t), pr_ * np.sin(t)))
                n.append((nn[0], nn[1] * np.cos(t), nn[1] * np.sin(t)))
        tri = [(j, j + 1, seg + 2 + j) for j in range(seg)] + [(j, seg + 2 + j, seg + 1 + j) for j in range(seg)]
        add(v, n, part, tri)


band = lambda c, w=.007, r=1.32: [(c - w, R), (c - w * .8, R * r), (c - w * .3, R * r * 1.03), (c + w * .3, R * r * 1.03), (c + w * .8, R * r), (c + w, R)]
lathe([(HEAD - .024, R * 1.55), (HEAD - .004, R * 1.55), (HEAD, R * 1.75), (HEAD + .012, R * 1.75), (HEAD + .016, R * 1.2), (HEAD + .02, R)], 2)
lathe([(HEAD - .01, R), (.46, R), (.70, R), (.985, R)], 1)
for c in (.30, .455, .705, .86):
    lathe(band(c), 2)
lathe([(.462 + .0119 * k / 2, R * (1.14 if k % 2 else 1.04)) for k in range(40)], 3)
lathe([(.94, R), (.944, R * 1.3), (.962, R * 1.34), (.978, R * 1.2), (.991, R * .85), (.998, R * .4), (1.0, 0.0001)], 2)

V, N, M, I = np.array(V, np.float32), np.array(N), np.array(M), np.array(I)
raw = struct.pack('<II', len(V), len(I)) + V.tobytes()
raw += np.column_stack([np.round(np.clip(N, -1, 1) * 127), M]).astype(np.int8).tobytes() + I.astype('<u2').tobytes()
(out / 'spear.bin').write_bytes(raw)
print('spear', len(V), 'verts', len(I) // 3, 'tris', f'{len(raw) / 1e3:.0f} kB')
