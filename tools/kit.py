"""Small mesh kit used by the world scripts (runs inside Blender's Python).

Geometry is collected face by face in plain Python so the same arrays feed both
Cycles (for light baking) and the binary the website loads. Big flat surfaces
get a lightmap chart; small props are lit per vertex.
"""
import math

import numpy as np
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

# metres covered by one tile of each texture (u, v)
TILE = {
    'brick': (2.556, 2.556), 'rowlock': (1.6488, 0.4122), 'pavers': (1.6, 1.6), 'asphalt': (3.2, 3.2),
    'timber': (2.4, 1.2), 'floor': (1.8, 1.8), 'ceil': (2.2, 2.2), 'flat': (1.0, 1.0), 'sign': (1.0, 1.0),
}
MATS = list(TILE)


def lin(hexv):
    hexv = hexv.lstrip('#')
    c = np.array([int(hexv[i:i + 2], 16) for i in (0, 2, 4)]) / 255
    return tuple(np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4))


class Kit:
    def __init__(self):
        self.faces = []     # (group, mat, pts, uv, nrm, chart, chart_uv, col, gloss)
        self.charts = []    # [w, h, density]
        self.group = 'main'
        self.xf = None      # optional transform applied to every point/normal
        self.lights = []    # (pos, kind, size, group) – bulbs drawn as glows by the site

    # ── raw face ──
    def face(self, mat, pts, uv=None, nrm=None, chart=-1, cuv=None, col=(1, 1, 1), gloss=0.0):
        P = np.asarray(pts, float)
        if self.xf is not None:
            P0 = P
            P = np.array([self.xf @ Vector(p) for p in P])
            if nrm is not None:
                R = self.xf.to_3x3()
                nrm = np.array([(R @ Vector(n)).normalized() for n in nrm])
            if uv is None:
                uv = self._uv(mat, P0)
        if nrm is None:
            n = np.cross(P[1] - P[0], P[2] - P[0])
            if len(P) == 4:
                n = np.cross(P[2] - P[0], P[3] - P[1])
            ln = np.linalg.norm(n)
            if ln < 1e-12:
                return
            nrm = np.repeat((n / ln)[None], len(P), 0)
        if uv is None:
            uv = self._uv(mat, P)
        if cuv is None:
            cuv = np.zeros((len(P), 2))
        self.faces.append((self.group, mat, P, np.asarray(uv, float), np.asarray(nrm, float), chart, np.asarray(cuv, float), col, gloss))

    def _uv(self, mat, P):
        n = np.cross(P[1] - P[0], P[2] - P[0])
        a = np.abs(n)
        tu, tv = TILE[mat]
        if a[2] >= a[0] and a[2] >= a[1]:
            return np.stack([P[:, 0] / tu, P[:, 1] / tv], 1)
        if a[1] >= a[0]:
            return np.stack([P[:, 0] / tu, P[:, 2] / tv], 1)
        return np.stack([P[:, 1] / tu, P[:, 2] / tv], 1)

    def chart(self, w, h, density):
        self.charts.append([w, h, density])
        return len(self.charts) - 1

    # ── flat polygon, optional holes ──
    def poly(self, mat, outer, holes=(), lm=None, col=(1, 1, 1), gloss=0.0, uv=None, facing=None):
        loops = [[Vector(p) for p in outer]] + [[Vector(p) for p in h] for h in holes]
        flat = [p for l in loops for p in l]
        n = Vector((0, 0, 0))
        L = loops[0]
        for i, p in enumerate(L):
            q = L[(i + 1) % len(L)]
            n += Vector(((p.y - q.y) * (p.z + q.z), (p.z - q.z) * (p.x + q.x), (p.x - q.x) * (p.y + q.y)))
        n.normalize()
        if facing is not None and n.dot(Vector(facing)) < 0:
            n = -n
        up = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((0, 1, 0))
        ux = up.cross(n).normalized()
        uy = n.cross(ux)
        loc = np.array([[p.dot(ux), p.dot(uy)] for p in flat])
        lo = loc.min(0)
        ch = -1
        if lm:
            sz = loc.max(0) - lo
            ch = self.chart(sz[0], sz[1], lm)
        if len(loops) == 1 and len(L) in (3, 4):
            tris = [tuple(range(len(L)))]
        else:
            tris = tessellate_polygon(loops)
        A = np.array(flat)
        for t in tris:
            t = list(t)
            m = np.cross(A[t[1]] - A[t[0]], A[t[2]] - A[t[0]])
            if Vector(m).dot(n) < 0:
                t = t[::-1]
            self.face(mat, A[t], uv=None if uv is None else np.asarray(uv)[t], nrm=np.repeat(np.array(n)[None], len(t), 0),
                      chart=ch, cuv=loc[t] - lo, col=col, gloss=gloss)

    # ── boxes ──
    def box(self, mat, a, b, skip='', lm=None, col=(1, 1, 1), gloss=0.0):
        x0, y0, z0 = a
        x1, y1, z1 = b
        F = {
            'x': [(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)], 'X': [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)],
            'y': [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], 'Y': [(x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)],
            'z': [(x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)], 'Z': [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
        }
        for k, q in F.items():
            if k not in skip:
                self.poly(mat, q, lm=lm, col=col, gloss=gloss)

    def cbox(self, mat, a, b, c=0.008, skip='', col=(1, 1, 1), gloss=0.0):
        """Box with a soft chamfer; edges pick up light the way real joinery does."""
        a, b = np.array(a, float), np.array(b, float)
        c = min(c, *(0.45 * (b - a)))
        ctr, h = (a + b) / 2, (b - a) / 2
        for ax in range(3):
            for s in (-1, 1):
                if 'xyz'[ax] in skip and s < 0 or 'XYZ'[ax] in skip and s > 0:
                    continue
                u, v = (ax + 1) % 3, (ax + 2) % 3
                q, n = [], np.zeros(3)
                n[ax] = s
                for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    p = np.zeros(3)
                    p[ax], p[u], p[v] = s * h[ax], su * (h[u] - c), sv * (h[v] - c)
                    q.append(ctr + p)
                if s < 0:
                    q = q[::-1]
                self.face(mat, q, nrm=np.repeat(n[None], 4, 0), col=col, gloss=gloss)
        for ax in range(3):
            u, v = (ax + 1) % 3, (ax + 2) % 3
            for su in (-1, 1):
                for sv in (-1, 1):
                    if any(('xyz'[w] in skip and s < 0) or ('XYZ'[w] in skip and s > 0) for w, s in ((u, su), (v, sv))):
                        continue
                    nu, nv = np.zeros(3), np.zeros(3)
                    nu[u], nv[v] = su, sv

                    def P(e, on_u):
                        p = np.zeros(3)
                        p[ax] = e * (h[ax] - c)
                        p[u] = su * (h[u] if on_u else h[u] - c)
                        p[v] = sv * (h[v] - c if on_u else h[v])
                        return ctr + p
                    q = [P(-1, True), P(1, True), P(1, False), P(-1, False)]
                    n = [nu, nu, nv, nv]
                    g = np.cross(q[1] - q[0], q[2] - q[0])
                    if g @ (nu + nv) < 0:
                        q, n = q[::-1], n[::-1]
                    self.face(mat, q, nrm=n, col=col, gloss=gloss)

    # ── round things ──
    def ring_mesh(self, mat, rings, nrms, closed=True, col=(1, 1, 1), gloss=0.0, uv=None, lm=None, flip=False):
        """rings: list of (n,3) arrays joined into a skin."""
        R = len(rings)
        n = len(rings[0])
        cols = range(n if closed else n - 1)
        tu, tv = TILE[mat]
        ch = -1
        if lm:
            around = sum(np.linalg.norm(rings[0][(j + 1) % n] - rings[0][j]) for j in cols)
            along = sum(np.linalg.norm(rings[i + 1][0] - rings[i][0]) for i in range(R - 1))
            ch = self.chart(around, along, lm)
            cu = np.linspace(0, around, len(list(cols)) + 1)
            cv = np.concatenate([[0], np.cumsum([np.linalg.norm(rings[i + 1][0] - rings[i][0]) for i in range(R - 1)])])
        for i in range(R - 1):
            for j in cols:
                k = (j + 1) % n
                q = [rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j]]
                m = [nrms[i][j], nrms[i][k], nrms[i + 1][k], nrms[i + 1][j]]
                t = uv(i, j) if uv else [(j / n, i), ((j + 1) / n, i), ((j + 1) / n, i + 1), (j / n, i + 1)]
                c = [(cu[j], cv[i]), (cu[j + 1], cv[i]), (cu[j + 1], cv[i + 1]), (cu[j], cv[i + 1])] if lm else None
                if flip:
                    q, m, t = q[::-1], m[::-1], t[::-1]
                    c = c[::-1] if c else None
                P = np.array(q)
                # drop collapsed corners at poles
                keep = [a for a in range(4) if np.linalg.norm(P[a] - P[(a + 1) % 4]) > 1e-7]
                if len(keep) < 3:
                    continue
                self.face(mat, P[keep], uv=np.array(t)[keep], nrm=np.array(m)[keep], chart=ch, cuv=None if c is None else np.array(c)[keep], col=col, gloss=gloss)

    def lathe(self, mat, origin, profile, seg=16, axis=(0, 0, 1), col=(1, 1, 1), gloss=0.0, crease=0.6, lm=None):
        """profile: [(radius, height)] bottom → top, outside facing out."""
        o = np.array(origin, float)
        z = np.array(axis, float) / np.linalg.norm(axis)
        x = np.cross([0, 1, 0] if abs(z[1]) < 0.9 else [1, 0, 0], z)
        x /= np.linalg.norm(x)
        y = np.cross(z, x)
        ang = np.linspace(0, 2 * math.pi, seg, endpoint=False)
        rad = np.outer(np.cos(ang), x) + np.outer(np.sin(ang), y)
        pr = np.array(profile, float)
        d = np.diff(pr, axis=0)
        sn = np.stack([d[:, 1], -d[:, 0]], 1)
        sn /= np.linalg.norm(sn, axis=1, keepdims=True) + 1e-12
        for i in range(len(pr) - 1):
            n0 = n1 = sn[i]
            if i > 0 and sn[i] @ sn[i - 1] > crease:
                n0 = sn[i] + sn[i - 1]
            if i < len(sn) - 1 and sn[i] @ sn[i + 1] > crease:
                n1 = sn[i] + sn[i + 1]
            ra = o + rad * pr[i, 0] + z * pr[i, 1]
            rb = o + rad * pr[i + 1, 0] + z * pr[i + 1, 1]
            na = rad * n0[0] + z * n0[1]
            nb = rad * n1[0] + z * n1[1]
            na /= np.linalg.norm(na, axis=1, keepdims=True)
            nb /= np.linalg.norm(nb, axis=1, keepdims=True)
            self.ring_mesh(mat, [ra, rb], [na, nb], col=col, gloss=gloss, lm=lm)

    def tube(self, mat, pts, r, seg=6, col=(1, 1, 1), gloss=0.0, cap=False):
        P = np.array(pts, float)
        T = np.gradient(P, axis=0)
        T /= np.linalg.norm(T, axis=1, keepdims=True)
        up = np.array([0, 0, 1.0]) if abs(T[0][2]) < 0.95 else np.array([1.0, 0, 0])
        rings, nr = [], []
        ang = np.linspace(0, 2 * math.pi, seg, endpoint=False)
        rr = np.broadcast_to(np.asarray(r, float), (len(P),))
        for i in range(len(P)):
            x = np.cross(up, T[i])
            x /= np.linalg.norm(x)
            y = np.cross(T[i], x)
            up = y
            n = np.outer(np.cos(ang), x) + np.outer(np.sin(ang), y)
            rings.append(P[i] + n * rr[i])
            nr.append(n)
        self.ring_mesh(mat, rings, nr, col=col, gloss=gloss)
        if cap:
            for i, s in ((0, -1), (-1, 1)):
                c = P[i]
                for j in range(seg):
                    k = (j + 1) % seg
                    q = [c, rings[i][j], rings[i][k]]
                    if s < 0:
                        q = q[::-1]
                    self.face(mat, q, col=col, gloss=gloss)

    def ball(self, mat, c, r, seg=10, rings=6, col=(1, 1, 1), gloss=0.0, squash=1.0, jitter=0.0, rng=None):
        c = np.array(c, float)
        rows = []
        for i in range(rings + 1):
            t = math.pi * i / rings
            row = []
            for j in range(seg):
                p = 2 * math.pi * j / seg
                row.append((math.sin(t) * math.cos(p), math.sin(t) * math.sin(p), -math.cos(t) * squash))
            rows.append(np.array(row))
        if jitter:
            for i in range(1, rings):
                rows[i] = rows[i] * (1 + rng.uniform(-jitter, jitter, (seg, 1)))
        self.ring_mesh(mat, [c + q * r for q in rows], rows, col=col, gloss=gloss)

    # ── packing ──
    def pack(self, size, pad=3):
        """Skyline packer → (ox, oy, rot) per chart in px. Returns density scale used."""
        W, H = size
        lo, hi = 0.05, 8.0
        best = None
        for _ in range(18):
            k = math.sqrt(lo * hi)
            r = self._try_pack(W, H, k, pad)
            if r is None:
                hi = k
            else:
                lo, best = k, (k, r)
        k, place = best
        self.scale = k
        self.place = place
        self.atlas = size
        return k

    def _try_pack(self, W, H, k, pad):
        items = []
        for i, (w, h, d) in enumerate(self.charts):
            pw = max(2, math.ceil(w * d * k)) + pad * 2
            ph = max(2, math.ceil(h * d * k)) + pad * 2
            rot = ph > pw
            if rot:
                pw, ph = ph, pw
            if pw > W:
                return None
            items.append((ph, pw, i, rot))
        items.sort(reverse=True)
        sky = [[0, 4, W]]  # x, y, w – first rows kept free for the black texel
        place = {}
        for ph, pw, i, rot in items:
            best = None
            for s in range(len(sky)):
                x = sky[s][0]
                if x + pw > W:
                    break
                y, rem, t = 0, pw, s
                while rem > 0:
                    y = max(y, sky[t][1])
                    rem -= sky[t][2]
                    t += 1
                if y + ph <= H and (best is None or (y, x) < best[:2]):
                    best = (y, x, s)
            if best is None:
                return None
            y, x, s = best
            place[i] = (x, y, rot)
            new = [x, y + ph, pw]
            out = []
            for seg in sky:
                a, b = seg[0], seg[0] + seg[2]
                if b <= x or a >= x + pw:
                    out.append(seg)
                    continue
                if a < x:
                    out.append([a, seg[1], x - a])
                if b > x + pw:
                    out.append([x + pw, seg[1], b - x - pw])
            out.append(new)
            out.sort()
            sky = out
        return place

    def lm_uv(self, chart, cuv, pad=3):
        W, H = self.atlas
        if chart < 0:
            return np.full((len(cuv), 2), 1.0) / (W, H)
        x, y, rot = self.place[chart]
        w, h, d = self.charts[chart]
        s = d * self.scale
        c = cuv * s
        # stretch to the whole rounded rect so edges land on texel centres
        pw, ph = max(2, math.ceil(w * s)), max(2, math.ceil(h * s))
        c = c / (max(w * s, 1e-6), max(h * s, 1e-6)) * (pw - 1, ph - 1) + 0.5
        if rot:
            c = c[:, ::-1]
        return (c + (x + pad, y + pad)) / (W, H)


# ── shared shapes ──────────────────────────────────────────────────────
def arch_pts(cx, hw, spring, rise, seg=16):
    """Segmental arch, left → right, in (x, z)."""
    R = (hw * hw + rise * rise) / (2 * rise)
    zc = spring + rise - R
    t = math.asin(hw / R)
    a = np.linspace(-t, t, seg + 1)
    return [(cx + R * math.sin(b), zc + R * math.cos(b)) for b in a], R, zc, t


def catenary(a, b, sag, n=16):
    a, b = np.array(a, float), np.array(b, float)
    t = np.linspace(0, 1, n + 1)[:, None]
    p = a + (b - a) * t
    p[:, 2] -= (4 * sag * t * (1 - t))[:, 0]
    return p
