"""Pack baked geometry + light into what the website downloads.

    python tools/pack.py <bake_dir> <ext|int> <assets/world>

<part>.bin   u32 json length, json header, then vertex and index data (see planes())
<part>.bin.gz  the same, for browsers with DecompressionStream
<part>_base.webp, <part>_lamps.webp   light maps, stored as sqrt(light / range)
"""
import gzip
import json
import struct
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

src, part, out = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
out.mkdir(parents=True, exist_ok=True)
g = np.load(src / f'geo_{part}.npz')
meta = json.load(open(src / f'meta_{part}.json'))
RANGE = {}
enc = lambda x, k: np.clip(np.sqrt(np.clip(x, 0, None) / RANGE[k]), 0, 1)

# ── light maps ──
for k in ('base', 'lamps'):
    lm = np.load(src / f'lm_{part}_{k}.npy').astype(np.float32)
    top = lm.max(-1)
    RANGE[k] = float(np.percentile(top[top > 1e-4], 98.8)) * 1.3
    r = np.sqrt(np.clip(lm, 0, RANGE[k] * 1.5) / RANGE[k])
    r = cv2.bilateralFilter(r.astype(np.float32), 5, .05, 1.4)                    # knock back the last of the grain
    im = (np.clip(r, 0, 1)[::-1] * 255 + .5).astype(np.uint8)                              # image rows run top-down
    size = meta['atlas'][0] if k == 'lamps' else meta['atlas'][0] // 2
    im = Image.fromarray(im)
    if size != im.width:
        im = im.resize((size, size), Image.BOX)
    im.save(out / f'{part}_{k}.webp', quality=88 if k == 'lamps' else 82, method=6)

# ── vertices ──
V, N, U, L2, C = g['verts'], g['nrm'], g['uv1'].copy(), g['uv2'], g['col']
cnt, start, mat, grp, is_lm = g['cnt'], g['start'], g['mat'], g['grp'], g['lm']
face_of = np.repeat(np.arange(len(cnt)), cnt)
vl = {k: np.load(src / f'vl_{part}_{k}.npy').astype(np.float64) for k in ('base', 'lamps')}
# corners buried inside another piece bake pitch black and drag the whole face down: borrow from the nearest open corner that faces the same way
buried = (vl['base'].max(1) < 1e-5) & (vl['lamps'].max(1) < 1e-5) & ~is_lm[face_of]
face_n = np.round(N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-9))
for d in np.unique(face_n[buried], axis=0):
    a, b = np.nonzero(buried & (face_n == d).all(1))[0], np.nonzero(~buried & ~is_lm[face_of] & (face_n == d).all(1))[0]
    if not len(b):
        continue
    dist, near = cKDTree(V[b]).query(V[a], k=min(8, len(b)), distance_upper_bound=.7)
    w = np.where(np.isfinite(dist), 1 / (dist + .03) ** 2, 0)
    near = np.where(np.isfinite(dist), near, 0)
    t = w.sum(1)
    for k in vl:
        vl[k][a] = np.where(t[:, None] > 0, (vl[k][b][near] * w[..., None]).sum(1) / np.maximum(t, 1e-9)[:, None], vl[k][a])
# average bakes that share a spot and a facing: less noise, better reuse
key = np.unique(np.column_stack([np.round(V, 3), np.round(N, 1)]), axis=0, return_inverse=True)[1].ravel()
for k in vl:
    v = np.minimum(vl[k], 40)
    s = np.stack([np.bincount(key, v[:, c]) for c in range(3)], 1) / np.bincount(key)[:, None]
    v = s[key]
    v[is_lm[face_of]] = 0
    vl[k] = v
# keep texture coordinates small: whole tiles can be dropped per face (or per light chart)
fmin = np.minimum.reduceat(U, start, axis=0)
if is_lm.any():
    ids = np.unique(np.round(np.column_stack([mat, grp]), 0), axis=0, return_inverse=True)[1].ravel()
    for i in np.unique(ids[is_lm]):
        m = is_lm & (ids == i)
        fmin[m] = fmin[m].min(0)
U -= np.floor(fmin)[face_of]
UVS = 800.0 if U.max() < 40 else 32000 / U.max()

# split off the SqWires block so its small details get finer positions
groups = list(meta['groups'])
ctr = np.add.reduceat(V, start, axis=0) / cnt[:, None]
if part == 'ext':
    town = (grp == groups.index('main')) & ~((ctr[:, 0] > -27.3) & (ctr[:, 0] < 20.3) & (ctr[:, 1] > -4.4) & (ctr[:, 1] < 15))
    groups.append('town')
    grp = np.where(town, len(groups) - 1, grp)

tri = []
for n in (3, 4):
    f = np.nonzero(cnt == n)[0]
    s = start[f]
    tri.append(np.column_stack([s, s + 1, s + 2, f]))
    if n == 4:
        tri.append(np.column_stack([s, s + 2, s + 3, f]))
tri = np.concatenate(tri)

blob_v, blob_i, draws, boxes = [], [], [], {}
vo = io = 0
for gi, gname in enumerate(groups):
    fm = grp == gi
    if not fm.any():
        continue
    vm = fm[face_of]
    lo, hi = V[vm].min(0), V[vm].max(0)
    sc = float((hi - lo).max()) / 65534
    boxes[gname] = dict(o=[float(x) for x in lo], s=sc)
    for mi, mname in enumerate(meta['mats']):
        t = tri[(grp[tri[:, 3]] == gi) & (mat[tri[:, 3]] == mi)]
        if not len(t):
            continue
        idx = t[:, :3].ravel()
        rec = np.zeros(len(idx), dtype=[('p', '<u2', 3), ('g', '<u2'), ('n', 'i1', 4), ('u', '<i2', 2), ('l', '<u2', 2), ('c', 'u1', 4), ('a', 'u1', 4), ('b', 'u1', 4)])
        rec['p'] = np.round((V[idx] - lo) / sc)
        n = N[idx] / (np.linalg.norm(N[idx], axis=1, keepdims=True) + 1e-9)
        rec['n'][:, :3] = np.round(n * 127)
        rec['g'] = np.round(np.clip(C[idx, 3], 0, 1) * 65535)
        rec['u'] = np.round(U[idx] * UVS)
        rec['l'] = np.round(L2[idx] * 65535)
        rec['c'][:, :3] = np.round(np.sqrt(np.clip(C[idx, :3], 0, 1.5) / 1.5) * 255)
        rec['a'][:, :3] = np.round(enc(vl['base'][idx], 'base') * 255)
        rec['b'][:, :3] = np.round(enc(vl['lamps'][idx], 'lamps') * 255)
        u, first, inv = np.unique(rec, return_index=True, return_inverse=True)
        order = np.argsort(first)                      # keep authoring order: better cache use and gzip
        rank = np.empty(len(order), int)
        rank[order] = np.arange(len(order))
        ii = rank[inv.ravel()] + vo
        blob_v.append(u[order].tobytes())
        blob_i.append(ii.astype('<u4').tobytes())
        draws.append(dict(g=gname, m=mname, i=io, n=len(ii)))
        vo += len(u)
        io += len(ii)
head = dict(verts=vo, idx=io, stride=32, uv=UVS, range=RANGE, boxes=boxes, draws=draws,
            panes=meta['panes'], lights=[[round(l[0], 3), round(l[1], 3), round(l[2], 3), l[3], round(l[4], 2), l[5]] for l in meta['lights']])
if part == 'int':
    head['glasses'] = [[round(float(x), 3) for x in p] for p in meta.get('glasses', [])]
hj = json.dumps(head, separators=(',', ':')).encode()
hj += b' ' * (-(len(hj) + 4) % 4)


def planes(a):
    """Column by column, difference from the previous row, high bytes then low: gzips far better."""
    a = a.astype(np.int64)
    d = np.diff(a, axis=0, prepend=0) & 0xffff
    d = d.T.ravel()
    return (d >> 8).astype(np.uint8).tobytes() + (d & 255).astype(np.uint8).tobytes()


v16 = np.frombuffer(b''.join(blob_v), '<u2').reshape(-1, 16)
v8 = v16.view('u1').reshape(-1, 32)
idx = np.frombuffer(b''.join(blob_i), '<u4').astype(np.int64)
di = np.diff(idx, prepend=0)
zz = np.where(di >= 0, di * 2, -di * 2 - 1)
cols16 = [0, 1, 2, 3, 6, 7, 8, 9]                       # pos, gloss, uv, light uv
cols8 = [8, 9, 10, 20, 21, 22, 24, 25, 26, 28, 29, 30]  # normal, colour, moon, lamps
b8 = (np.diff(v8[:, cols8].astype(np.int64), axis=0, prepend=0) & 255).astype(np.uint8).T.tobytes()
zi = b''.join(((zz >> (8 * k)) & 255).astype(np.uint8).tobytes() for k in (2, 1, 0))
raw = struct.pack('<I', len(hj)) + hj + planes(v16[:, cols16]) + b8 + zi
(out / f'{part}.bin').write_bytes(raw)
gz = gzip.compress(raw, 9, mtime=0)
(out / f'{part}.bin.gz').write_bytes(gz)
print(part, 'verts', vo, 'tris', io // 3, 'draws', len(draws), f'raw {len(raw) / 1e6:.2f} MB gz {len(gz) / 1e6:.2f} MB', 'range', {k: round(v, 3) for k, v in RANGE.items()},
      {k: round(v['s'] * 1000, 2) for k, v in boxes.items()}, {f.name: f'{f.stat().st_size / 1e3:.0f}k' for f in out.glob(f'{part}_*.webp')})
