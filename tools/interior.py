"""The Front Room, dressed for the wedding. Same axes as exterior.py: you walk in
through the carriage doors at y = 0 and down +y to the far wall."""
import math

import numpy as np
from mathutils import Matrix, Vector

from exterior import FLOWERS, GREEN, GREEN_D, IRON, STONE, arch_ring, bouquet, candle, hole, reveal
from kit import arch_pts, catenary, lin

HX, Y0, Y1, H = 5.0, .64, 27.0, 5.3          # half width, front wall, far wall, ceiling
WINY = [4.4, 8.4, 12.4, 16.4, 20.4, 24.2]
BAYY = [2.4, 6.4, 10.4, 14.4, 18.4, 22.3]
WI = dict(hw=.80, sill=1.05, spring=2.95, rise=.30)
TX, TW, TY0, TY1 = 2.75, 1.06, 3.4, 17.3
GOLD, GOLD_D = lin('c79a4e'), lin('8c6428')
GALV, SEAT, STEEL = lin('8d9291'), lin('8f1c22'), lin('4a4744')
LINEN, BLUSH = lin('efe9dd'), lin('dcb9a6')
FRAME = dict(z=2.98, hw=1.24, hh=1.498)       # the big photo at the end of the room
FLOOR = .19


def swap(K, side):
    """Lay geometry out along x at y = 0, then stand it on a side wall."""
    a = math.pi / 2 if side < 0 else -math.pi / 2
    return Matrix.Translation((side * HX, 0, 0)) @ Matrix.Rotation(a, 4, 'Z')


def side_window(K, s):
    o = WI
    hw, sill = o['hw'], o['sill']
    reveal(K, hole(s, o, sill), 0, .30, 'brick', 34)
    arch_ring(K, s, o, -.014, lm=56)
    K.cbox('flat', (s - hw - .1, -.16, sill - .07), (s + hw + .1, .29, sill), .012, col=GREEN, gloss=.35)
    y0, y1 = .20, .28
    for a, b in ((s - hw, s - hw + .08), (s + hw - .08, s + hw)):
        K.cbox('flat', (a, y0, sill), (b, y1, 3.0), .008, skip='zZ', col=GREEN, gloss=.35)
    K.cbox('flat', (s - hw, y0, sill), (s + hw, y1, sill + .08), .008, skip='xX', col=GREEN, gloss=.35)
    K.cbox('flat', (s - hw, y0 - .01, 2.12), (s + hw, y1, 2.18), .008, skip='xX', col=GREEN, gloss=.35)
    K.cbox('flat', (s - hw, y0 - .02, 2.90), (s + hw, y1, 2.98), .008, skip='xX', col=GREEN, gloss=.35)
    arc, *_ = arch_pts(s, hw - .002, o['spring'], o['rise'], 12)
    K.poly('flat', [(s - hw, y0 + .02, 2.97)] + [(x, y0 + .02, z) for x, z in arc] + [(s + hw, y0 + .02, 2.97)], col=GREEN, facing=(0, -1, 0))
    for x in (s - .24, s + .24):
        K.box('flat', (x - .012, y0 + .03, sill + .07), (x + .012, y1 - .02, 2.91), skip='zZ', col=GREEN_D)


def wall_frame(K, s, z, hw, hh, panes, kind='mirror'):
    molding(K, s, z, hw, hh, .085, .05)
    K.poly('flat', [(s - hw, -.012, z - hh), (s + hw, -.012, z - hh), (s + hw, -.012, z + hh), (s - hw, -.012, z + hh)], col=lin('1b1815') if kind == 'mirror' else lin('6d5a45'), gloss=.5, facing=(0, -1, 0))


def molding(K, cx, z, hw, hh, w, d, col=GOLD):
    """Mitred picture frame with a proper profile."""
    prof = [(0, .10), (.10, .34), (.22, .40), (.34, .72), (.52, 1.0), (.70, .92), (.80, .66), (.92, .60), (1.0, .0)]
    C = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    for i in range(4):
        a, b = C[i], C[(i + 1) % 4]
        n = np.array([(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2])
        for (u0, v0), (u1, v1) in zip(prof[:-1], prof[1:]):
            def P(c, u, v):
                return (cx + c[0] * (hw + u * w), -v * d - .001, z + c[1] * (hh + u * w))
            q = [P(a, u0, v0), P(b, u0, v0), P(b, u1, v1), P(a, u1, v1)]
            m = np.array([0, -(u1 - u0) * w, 0]) + n * (v0 - v1) * d
            if np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[0])) @ m < 0:
                q = q[::-1]
            K.face('flat', q, col=tuple(np.array(col) * (.55 + .5 * (v0 + v1) / 2)), gloss=.75)


def pendant(K, x, y, z):
    K.tube('flat', [(x, y, z + .30), (x, y, 4.5)], .011, 5, col=GALV, gloss=.4)
    K.lathe('flat', (x, y, z), [(.225, 0), (.235, .012), (.225, .03), (.19, .075), (.12, .115), (.062, .135), (.055, .20), (.04, .235), (.012, .30)], 16, col=GALV, gloss=.45)
    K.lathe('flat', (x, y, z), [(.05, .125), (.12, .10), (.19, .062), (.222, .012), (.225, 0)], 16, col=lin('d8cbb2'))
    for i in range(8):
        a = i * math.pi / 4
        c, s = math.cos(a), math.sin(a)
        K.tube('flat', [(x + .225 * c, y + .225 * s, z), (x + .17 * c, y + .17 * s, z - .055), (x + .06 * c, y + .06 * s, z - .085)], .0035, 3, col=GALV)
    a = np.linspace(0, 2 * math.pi, 17)
    for r, zz in ((.17, -.055), (.06, -.085)):
        K.tube('flat', [(x + r * math.cos(t), y + r * math.sin(t), z + zz) for t in a], .0035, 3, col=GALV)
    K.lights.append(((x, y, z + .045), 'pendant', 1.0, K.group))


def chair(K, x, y, ang, z=FLOOR):
    """Steel ladder-back with a red pad."""
    keep = K.xf
    K.xf = Matrix.Translation((x, y, z)) @ Matrix.Rotation(ang, 4, 'Z')
    st, gl = STEEL, .55
    for s in (-1, 1):
        K.tube('flat', [(s * .19, .20, 0), (s * .19, .19, .44), (s * .185, .215, .66), (s * .18, .265, .93)], .014, 5, col=st, gloss=gl)
        K.tube('flat', [(s * .17, -.19, 0), (s * .165, -.17, .43)], .013, 5, col=st, gloss=gl)
    for zz, yy in ((.56, .205), (.66, .218), (.76, .235), (.87, .256)):
        n = 4
        for i in range(n):
            u0, u1 = -1 + 2 * i / n, -1 + 2 * (i + 1) / n
            y0, y1 = yy + .035 * (1 - u0 * u0), yy + .035 * (1 - u1 * u1)
            for sgn in (-1, 1):
                q = [(u0 * .18, y0 + sgn * .004, zz), (u1 * .18, y1 + sgn * .004, zz), (u1 * .18, y1 + sgn * .004, zz + .055), (u0 * .18, y0 + sgn * .004, zz + .055)]
                K.face('flat', q if sgn < 0 else q[::-1], col=st, gloss=gl)
    K.lathe('flat', (0, 0, .43), [(.185, 0), (.205, .012), (.21, .03), (.19, .052), (.12, .062), (0, .064)], 14, col=SEAT, gloss=.6)
    a = np.linspace(0, 2 * math.pi, 13)
    K.tube('flat', [(.175 * math.cos(t), .185 * math.sin(t), .20) for t in a], .008, 3, col=st, gloss=gl)
    K.xf = keep


def table(K, x0, x1, y0, y1, z, rng, drop=.68, lm=54, fold=.12):
    """Linen-covered table: flat top, soft pleats in the skirt."""
    K.poly('flat', [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], lm=lm, col=LINEN, facing=(0, 0, 1))
    P, N = [], []
    for a, b, n in (((x0, y0), (x1, y0), (0, -1)), ((x1, y0), (x1, y1), (1, 0)), ((x1, y1), (x0, y1), (0, 1)), ((x0, y1), (x0, y0), (-1, 0))):
        L = math.dist(a, b)
        k = max(3, int(L / fold))
        for i in range(k):
            t = i / k
            P.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
            N.append(n)
    P, N = np.array(P), np.array(N, float)
    m = len(P)
    ph = np.cumsum(rng.uniform(.6, 1.4, m)) * 2.2
    rows, nr = [], []
    for h, amp in ((0, 0), (.05, .004), (.30, .017), (drop, .034)):
        off = amp * np.sin(ph) + (h > 0) * .008
        q = P + N * off[:, None]
        rows.append(np.column_stack([q, np.full(m, z - h)]))
        d = np.roll(rows[-1], -1, 0) - np.roll(rows[-1], 1, 0)
        nn = np.column_stack([d[:, 1], -d[:, 0], np.full(m, .001 if h else .06)])
        nn /= np.linalg.norm(nn, axis=1, keepdims=True)
        nr.append(nn)
    K.ring_mesh('flat', rows[::-1], nr[::-1], col=LINEN)


def setting(K, x, y, s, z, glasses):
    """Charger, plate, napkin; glasses are drawn by the site. s = side the guest sits on."""
    K.lathe('flat', (x, y, z), [(.150, .002), (.152, .008), (.115, .009), (.0, .009)], 14, col=GOLD, gloss=.7)
    K.lathe('flat', (x, y, z), [(.118, .010), (.120, .018), (.085, .013), (0, .013)], 14, col=lin('f4efe4'), gloss=.5)
    K.cbox('flat', (x - .10, y - .032, z + .014), (x + .10, y + .032, z + .022), .003, skip='z', col=BLUSH)
    glasses.append((x - s * .20, y - .14, z))
    if (round(y * 10) % 2) == 0:
        glasses.append((x - s * .235, y - .045, z))


def pedestal(K, x, y, h, rng, r=.34):
    K.lathe('flat', (x, y, FLOOR), [(.17, 0), (.17, .04), (.12, .07), (.075, .16), (.06, h * .5), (.075, h - .12), (.13, h - .04), (.13, h)], 14, col=GOLD_D, gloss=.6)
    bouquet(K, x, y, FLOOR + h, r, rng, FLOWERS, None, 90)
    for i in range(16):       # trailing greens
        a = rng.random() * 6.283
        d = np.array([math.cos(a), math.sin(a), 0])
        p = np.array([x, y, FLOOR + h + .1]) + d * r * .7
        L = rng.uniform(.25, .55)
        s = np.array([-d[1], d[0], 0]) * .035
        c = tuple(np.array(lin('41603a')) * rng.uniform(.7, 1.2))
        for j in range(4):
            q = p + d * .05 * j + np.array([0, 0, -L * j / 4])
            K.face('flat', [q - s, q + d * .05 + np.array([0, 0, -L / 5]), q + s], nrm=np.repeat([d], 3, 0), col=c)


def build(K):
    rng = np.random.default_rng(63104)
    panes, glasses = [], []
    K.group = 'hall'
    # ── shell ──
    K.poly('floor', [(-HX, .2, FLOOR), (HX, .2, FLOOR), (HX, Y1, FLOOR), (-HX, Y1, FLOOR)], lm=44, facing=(0, 0, 1),
           uv=[(.2 / 1.8, -HX / 1.8), (.2 / 1.8, HX / 1.8), (Y1 / 1.8, HX / 1.8), (Y1 / 1.8, -HX / 1.8)])
    K.poly('ceil', [(-HX, .2, H), (HX, .2, H), (HX, Y1, H), (-HX, Y1, H)], lm=22, facing=(0, 0, -1))
    d = [(x, Y0, z) for x, z in hole(0, dict(hw=1.95, spring=3.22, rise=.62), FLOOR + .001)]
    K.poly('brick', [(-HX, Y0, FLOOR), (HX, Y0, FLOOR), (HX, Y0, H), (-HX, Y0, H)], [d], lm=20, facing=(0, 1, 0))
    for side in (-1, 1):
        K.xf = swap(K, side)
        sg = -side                                   # local x runs along ±y
        loc = [sg * y for y in WINY]
        a, b = sorted((sg * .2, sg * Y1))
        K.xf = None
        W = swap(K, side)
        tp = lambda x, z: tuple(W @ Vector((x, 0, z)))
        K.poly('brick', [tp(a, FLOOR), tp(b, FLOOR), tp(b, H), tp(a, H)], [[tp(x, z) for x, z in hole(s, WI, WI['sill'])] for s in loc], lm=56, facing=(-side, 0, 0))
        K.xf = W
        for s in loc:
            side_window(K, s)
        for i, y in enumerate((6.4, 10.4, 14.4, 18.4)):
            pass
        for i, y in enumerate((2.4, 6.4, 10.4, 14.4, 18.4, 22.3)):
            for off in (-.62, .62):
                if i % 2 == 0 and side < 0 or i % 2 and side > 0:
                    wall_frame(K, sg * y + off, 2.35, .24, .34, panes)
        K.xf = None
        for y in WINY:
            c = tuple(W @ Vector((sg * y, .27, 1.98)))
            panes.append(dict(c=c, hw=.72, hh=.92, n=0, side=side, kind='night', lit=False, seed=float(rng.random())))
    # far wall with two arched windows and the big picture between them
    K.poly('brick', [(-HX, Y1, FLOOR), (HX, Y1, FLOOR), (HX, Y1, H), (-HX, Y1, H)],
           [[(x, Y1, z) for x, z in hole(s * 3.45, WI, WI['sill'])] for s in (-1, 1)], lm=70, facing=(0, -1, 0))
    K.xf = Matrix.Translation((0, Y1, 0))
    for s in (-3.45, 3.45):
        side_window(K, s)
        panes.append(dict(c=(s, Y1 + .27, 1.98), hw=.72, hh=.92, n=-1, kind='night', lit=False, seed=float(rng.random())))
    f = FRAME
    molding(K, 0, f['z'], f['hw'], f['hh'], .20, .11)
    K.poly('flat', [(-f['hw'], -.004, f['z'] - f['hh']), (f['hw'], -.004, f['z'] - f['hh']), (f['hw'], -.004, f['z'] + f['hh']), (-f['hw'], -.004, f['z'] + f['hh'])], col=lin('8a8580'), facing=(0, -1, 0))
    K.tube('flat', [(-.55, -.02, 4.80), (-.55, -.34, 4.86), (.55, -.34, 4.86), (.55, -.02, 4.80)], .011, 6, col=GOLD_D, gloss=.6)
    K.tube('flat', [(-.62, -.35, 4.85), (.62, -.35, 4.85)], .032, 8, col=GOLD, gloss=.7, cap=True)
    K.xf = None

    # ── timber frame ──
    for y in BAYY:
        for s in (-1, 1):
            x = s * 4.72
            K.poly_box = None
            timber_post(K, x, y, .15, FLOOR, 4.42)
            brace(K, s, y)
        timber_beam(K, y)
    for x in np.linspace(-4.4, 4.4, 9):
        joist(K, x)

    # ── tables ──
    top = FLOOR + .76
    for s in (-1, 1):
        a, b = s * TX - TW / 2, s * TX + TW / 2
        table(K, a, b, TY0, TY1, top, rng)
        K.poly('flat', [(s * TX - .17, TY0 - .001, top + .002), (s * TX + .17, TY0 - .001, top + .002), (s * TX + .17, TY1 + .001, top + .002), (s * TX - .17, TY1 + .001, top + .002)], lm=40, col=BLUSH, facing=(0, 0, 1))
        for ye, n in ((TY0, -1), (TY1, 1)):
            K.poly('flat', [(s * TX - .17, ye + n * .03, top - .34), (s * TX + .17, ye + n * .03, top - .34), (s * TX + .17, ye + n * .004, top + .002), (s * TX - .17, ye + n * .004, top + .002)], col=BLUSH, facing=(0, n, 0))
        n = 18
        for i in range(n):
            y = TY0 + (TY1 - TY0) * (i + .5) / n
            for e in (-1, 1):
                setting(K, s * TX + e * (TW / 2 - .19), y, e, top, glasses)
                jit = rng.uniform(-.06, .06)
                chair(K, s * TX + e * (TW / 2 + .30) + rng.uniform(-.02, .05) * e, y + rng.uniform(-.02, .02), (-math.pi / 2 if e > 0 else math.pi / 2) + jit)
        m = 9
        for i in range(m):
            y = TY0 + (TY1 - TY0) * (i + .5) / m
            bouquet(K, s * TX, y, top, .155, rng, FLOWERS, (.15, .055, GOLD), 26)
            for dy, h in ((-.52, .16), (-.68, .09), (.55, .12), (.71, .20)):
                yy = y + dy
                if TY0 + .1 < yy < TY1 - .1:
                    candle(K, s * TX + rng.uniform(-.08, .08), yy, top, h)
        for i in range(7):
            pendant(K, s * TX, TY0 + 1.0 + i * 2.0, 2.78)

    # ── the end of the room ──
    for s in (-1, 1):
        pedestal(K, s * 1.98, Y1 - .62, 1.25, rng, .42)
        pedestal(K, s * 2.62, Y1 - 1.15, .72, rng, .34)
    for i in range(30):
        x = -1.55 + 3.1 * (i + .5) / 30 + rng.uniform(-.04, .04)
        y = Y1 - .30 - rng.uniform(0, .55)
        h = rng.choice([.10, .16, .24, .34, .46])
        r = rng.choice([.036, .045])
        if h > .3 and abs(x) < .7:
            h = .2
        candle(K, x, y, FLOOR, h, r)
    for i in range(3):
        for s in (-1, 1):
            bouquet(K, s * (.35 + .52 * i), Y1 - .20, FLOOR, .17, rng, FLOWERS, None, 24)

    # ── fairy strands under the beams ──
    for x in (-3.9, -1.3, 1.3, 3.9):
        for a, b in zip([.8] + BAYY, BAYY + [Y1 - .1]):
            L = b - a
            n = int(L / .30)
            p = catenary((x, a, 4.36), (x, b, 4.36), .34, 10)
            K.tube('flat', p, .004, 3, col=lin('0d0c0c'))
            for i in range(n):
                t = (i + .5) / n
                K.lights.append(((x, a + L * t, 4.36 - 4 * .34 * t * (1 - t) - .02), 'fairy', 1.3, K.group))
    # uplights on the brick
    ups = [(s * (HX - .16), y) for s in (-1, 1) for y in BAYY[:-1]] + [(s * 2.42, Y1 - .16) for s in (-1, 1)] + [(s * 4.55, Y1 - .16) for s in (-1, 1)]
    for x, y in ups:
        yy = y + (.34 if abs(x) > 4.7 else 0)
        K.lathe('flat', (x, yy, FLOOR), [(.075, 0), (.08, .13), (.065, .13), (.06, .10), (0, .10)], 10, col=IRON, gloss=.4)
        K.lights.append(((x, yy, FLOOR + .12), 'uplight', 1.0, K.group))
    K.glasses = glasses
    return panes


def timber_post(K, x, y, h, z0, z1):
    T = 2.4
    for (nx, ny) in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        if nx:
            q = [(x + nx * h, y - h, z0), (x + nx * h, y + h, z0), (x + nx * h, y + h, z1), (x + nx * h, y - h, z1)]
            k = [y - h, y + h]
        else:
            q = [(x - h, y + ny * h, z0), (x + h, y + ny * h, z0), (x + h, y + ny * h, z1), (x - h, y + ny * h, z1)]
            k = [x - h, x + h]
        o = (x * 1.7 + y * .37 + nx * .3 + ny * .6) % 1
        uv = [(z0 / T, o + 0), (z0 / T, o + .25), (z1 / T, o + .25), (z1 / T, o)]
        K.poly('timber', q, lm=34, uv=uv, facing=(nx, ny, 0))


def timber_beam(K, y, h=.17, z0=4.40, z1=4.78):
    T = 2.4
    o = (y * .37) % 1
    e = HX
    K.poly('timber', [(-e, y - h, z0), (e, y - h, z0), (e, y + h, z0), (-e, y + h, z0)], lm=30, uv=[(-e / T, o), (e / T, o), (e / T, o + .28), (-e / T, o + .28)], facing=(0, 0, -1))
    for s in (-1, 1):
        K.poly('timber', [(-e, y + s * h, z0), (e, y + s * h, z0), (e, y + s * h, z1), (-e, y + s * h, z1)], lm=30, uv=[(-e / T, o + .3), (e / T, o + .3), (e / T, o + .62), (-e / T, o + .62)], facing=(0, s, 0))


def brace(K, s, y, h=.09):
    T = 2.4
    a, b = np.array([s * 4.60, 3.35]), np.array([s * 3.55, 4.42])
    d = (b - a) / np.linalg.norm(b - a)
    m = np.array([-d[1], d[0]]) * h
    L = np.linalg.norm(b - a)
    P = [a + m, b + m, b - m, a - m]
    for t in (-1, 1):
        K.poly('timber', [(p[0], y + t * h, p[1]) for p in P], lm=26, uv=[(0, .1), (L / T, .1), (L / T, .25), (0, .25)], facing=(0, t, 0))
    for sg in (1, -1):
        p, q = a + m * sg, b + m * sg
        K.poly('timber', [(p[0], y - h, p[1]), (q[0], y - h, q[1]), (q[0], y + h, q[1]), (p[0], y + h, p[1])], lm=26, uv=[(0, .4), (L / T, .4), (L / T, .55), (0, .55)], facing=(m[0] * sg, 0, m[1] * sg))


def joist(K, x, h=.055, z0=4.78, z1=5.02):
    T = 2.4
    o = (x * .61) % 1
    ya, yb = .7, Y1
    K.poly('timber', [(x - h, ya, z0), (x + h, ya, z0), (x + h, yb, z0), (x - h, yb, z0)], lm=16, uv=[(ya / T, o), (ya / T, o + .09), (yb / T, o + .09), (yb / T, o)], facing=(0, 0, -1))
    for s in (-1, 1):
        K.poly('timber', [(x + s * h, ya, z0), (x + s * h, yb, z0), (x + s * h, yb, z1), (x + s * h, ya, z1)], lm=16, uv=[(ya / T, o + .1), (yb / T, o + .1), (yb / T, o + .3), (ya / T, o + .3)], facing=(s, 0, 0))


def light_up(K, panes, light, bg, C):
    import bpy
    base = bpy.data.collections['base']
    W, A = C['WARM'], C['AMBER']
    for i, (p, kind, s, g) in enumerate(K.lights):
        p = Vector(p)
        if kind == 'pendant':
            light('SPOT', p + Vector((0, 0, -.02)), 105, W, .05, direction=(0, 0, -1), spot=(math.radians(142), .55))
        elif kind == 'flame':
            light('POINT', p, 1.5, C['CANDLE'], .014)
        elif kind == 'uplight':
            toward = Vector((math.copysign(.10, p.x), 0, 1)) if abs(p.x) > 4.7 else Vector((0, .10, 1))
            light('SPOT', p, 70, A, .03, direction=toward, spot=(math.radians(58), .8))
        elif kind == 'fairy' and i % 4 == 0:
            light('POINT', p, 1.5, W, .02)
    f = FRAME
    light('AREA', (0, Y1 - .36, 4.80), 34, (1, .74, .46), 1.1, (0, .42, -1), size_y=.05)
    light('AREA', (0, .5, 2.2), 26, (.55, .68, 1), 3.4, (0, 1, 0), size_y=3, coll=base)
    for p in panes:
        if p['kind'] == 'night':
            n = Vector((-p['side'], 0, 0)) if p['n'] == 0 else Vector((0, -1, 0))
            light('AREA', Vector(p['c']) + n * .02, 5.5, (.45, .62, 1), 1.4, n, size_y=1.8, coll=base)
    bg.inputs[0].default_value = (.02, .035, .07, 1)
    bg.inputs[1].default_value = .12
    panes.append(dict(c=(0, Y1 - .01, f['z']), hw=f['hw'], hh=f['hh'], n=-1, kind='photo', photo='proposal', lit=True, seed=0.))


P = (585, 1266)
CAMS = {
    'enter': ((0, 1.0, 1.75), (0, 27, 1.9), 66, P, 0.6),
    'aisle': ((0, 7.0, 1.75), (0, 27, 2.1), 66, P, 0.6),
    'hero': ((0, 20.0, 1.65), (0, 27, 2.35), 66, P, 0.6),
    'hero_wide': ((0, 18.6, 1.6), (0, 27, 2.25), 40, (1440, 810), 0.6),
    'room_wide': ((0, 2.0, 1.9), (0, 27, 1.9), 46, (1440, 810), 0.6),
}
