"""SqWires and its street, modelled from the venue photos.

Metres. x runs along the facade, y goes into the building (the wall is y = 0,
the street is negative y), z is up.
"""
import math

import numpy as np
from mathutils import Matrix, Vector

from kit import arch_pts, catenary, lin

GREEN, GREEN_D = lin('2f5f53'), lin('244a41')
RED, MAROON = lin('8c3029'), lin('4d211f')
IRON, STONE, CURB = lin('17181a'), lin('a89a86'), lin('6f6b66')
TERRA, BRASS, CREAM = lin('9a5a3c'), lin('b98a45'), lin('e6dcc4')
WALK = 0.14

PHOTO_X = [-20.2, -16.9, -13.6, -10.3, -7.0, -3.7]      # windows the camera tracks past
OTHER_X = [3.7, 7.0, 10.3, 13.6]
X0, X1 = -26.0, 18.0
SPLIT = -5.35
WIN = dict(hw=0.86, sill=0.84, spring=2.98, rise=0.30)
DOOR = dict(hw=1.95, spring=3.22, rise=0.62)
GLASS = (0.70, 0.98, 2.84)                               # half width, bottom, top
SPEAR_Z = 8.42


def hole(cx, o, base):
    arc, *_ = arch_pts(cx, o['hw'], o['spring'], o['rise'], 14)
    return [(cx - o['hw'], base)] + arc + [(cx + o['hw'], base)]


def reveal(K, pts, y0, y1, mat, lm, col=(1, 1, 1)):
    """Inside faces of an opening. pts run round the opening in (x, z)."""
    P = np.array(pts)
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    ch = K.chart(s[-1], y1 - y0, lm) if lm else -1
    ctr = P.mean(0)
    N = []
    for i in range(len(P) - 1):
        d = P[i + 1] - P[i]
        n = np.array([-d[1], d[0]]) / (np.linalg.norm(d) + 1e-9)
        if n @ (ctr - (P[i] + P[i + 1]) / 2) < 0:
            n = -n
        N.append(n)
    for i in range(len(P) - 1):
        a, b, n = P[i], P[i + 1], N[i]
        q = [(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])]
        c = [(s[i], 0), (s[i + 1], 0), (s[i + 1], y1 - y0), (s[i], y1 - y0)]
        uv = [(0.02, s[i] / 2.556), (0.02, s[i + 1] / 2.556), ((y1 - y0) / 2.556 + .02, s[i + 1] / 2.556), ((y1 - y0) / 2.556 + .02, s[i] / 2.556)]
        g = np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[0]))
        if g @ (n[0], 0, n[1]) < 0:
            q, c, uv = q[::-1], c[::-1], uv[::-1]
        K.face(mat, q, uv=uv, nrm=np.repeat([[n[0], 0, n[1]]], 4, 0), chart=ch, cuv=np.array(c), col=col)


def arch_ring(K, cx, o, y, width=0.4122, lm=70, extra=0.10, seg=18):
    """The fan of bricks-on-end over an opening."""
    _, R, zc, t = arch_pts(cx, o['hw'], o['spring'], o['rise'])
    t2 = t + extra / R
    a = np.linspace(-t2, t2, seg + 1)
    L = 2 * t2 * R
    ch = K.chart(L, width, lm)
    off = (cx * 0.37) % 1
    for i in range(seg):
        q, uv, c = [], [], []
        for b, r in ((a[i], R), (a[i + 1], R), (a[i + 1], R + width), (a[i], R + width)):
            q.append((cx + r * math.sin(b), y, zc + r * math.cos(b)))
            uv.append((off + b * R / 1.6488, (r - R) / 0.4122))
            c.append(((b + t2) * R, r - R))
        K.face('rowlock', q, uv=uv, nrm=np.repeat([[0, -1, 0]], 4, 0), chart=ch, cuv=np.array(c))
        for r, s in ((R, -1), (R + width, 1)):       # thin edges so the ring stands proud
            p = [(cx + r * math.sin(a[i]), y, zc + r * math.cos(a[i])), (cx + r * math.sin(a[i + 1]), y, zc + r * math.cos(a[i + 1]))]
            q = [p[0], p[1], (p[1][0], 0.0, p[1][2]), (p[0][0], 0.0, p[0][2])]
            m = (a[i] + a[i + 1]) / 2
            n = (s * math.sin(m), 0, s * math.cos(m))
            if np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[0])) @ n < 0:
                q = q[::-1]
            K.face('brick', q, uv=[(0, 0), (.1, 0), (.1, .01), (0, .01)], nrm=np.repeat([n], 4, 0))


def window(K, cx, photo, rng):
    o = WIN
    hw, sill = o['hw'], o['sill']
    reveal(K, hole(cx, o, sill), 0.0, 0.24, 'brick', 40)
    arch_ring(K, cx, o, -0.014)
    K.cbox('flat', (cx - hw - .09, -.075, sill - .11), (cx + hw + .09, .13, sill), .012, col=STONE)
    y0, y1 = .10, .21
    gx, g0, g1 = GLASS
    # outer frame, arched head panel, inner sash
    K.cbox('flat', (cx - hw, y0, sill), (cx - hw + .085, y1, 2.96), .01, skip='xz', col=GREEN, gloss=.35)
    K.cbox('flat', (cx + hw - .085, y0, sill), (cx + hw, y1, 2.96), .01, skip='Xz', col=GREEN, gloss=.35)
    K.cbox('flat', (cx - hw + .08, y0 + .005, sill), (cx + hw - .08, y1, sill + .075), .01, skip='z', col=GREEN, gloss=.35)
    K.cbox('flat', (cx - hw, y0 - .02, 2.90), (cx + hw, y1, 2.985), .012, col=GREEN, gloss=.35)
    arc, *_ = arch_pts(cx, hw - .002, o['spring'], o['rise'], 14)
    K.poly('flat', [(cx - hw, .125, 2.96)] + [(x, .125, z) for x, z in arc] + [(cx + hw, .125, 2.96)], lm=60, col=GREEN, gloss=.3, facing=(0, -1, 0))
    a2, *_ = arch_pts(cx, hw - .11, o['spring'] - .005, o['rise'] - .085, 14)
    ring = [(x, .108, z) for x, z in a2]
    K.tube('flat', ring, .012, 5, col=GREEN, gloss=.3)
    s0, s1 = .145, .185
    K.cbox('flat', (cx - hw + .08, s0, sill + .07), (cx - gx, s1, 2.905), .008, skip='x', col=GREEN_D, gloss=.35)
    K.cbox('flat', (cx + gx, s0, sill + .07), (cx + hw - .08, s1, 2.905), .008, skip='X', col=GREEN_D, gloss=.35)
    K.cbox('flat', (cx - gx, s0, sill + .07), (cx + gx, s1, g0), .008, skip='xX', col=GREEN_D, gloss=.35)
    K.cbox('flat', (cx - gx, s0, g1), (cx + gx, s1, 2.905), .008, skip='xX', col=GREEN_D, gloss=.35)
    if photo:
        d = .60
        wood = lin('5a3a26')
        K.poly('flat', [(cx - gx - .02, .19, g0), (cx + gx + .02, .19, g0), (cx + gx + .2, d, g0), (cx - gx - .2, d, g0)], lm=60, col=wood, facing=(0, 0, 1))
        K.poly('flat', [(cx - gx - .02, .19, g1), (cx + gx + .02, .19, g1), (cx + gx + .2, d, g1), (cx - gx - .2, d, g1)], lm=30, col=wood, facing=(0, 0, -1))
        for s in (-1, 1):
            K.poly('flat', [(cx + s * (gx + .02), .19, g0), (cx + s * (gx + .2), d, g0), (cx + s * (gx + .2), d, g1), (cx + s * (gx + .02), .19, g1)], lm=30, col=wood, facing=(-s, 0, 0))
        sill_props(K, cx, g0, rng)
    else:
        for x in (cx - gx / 3, cx + gx / 3):
            K.box('flat', (x - .013, s0 + .008, g0), (x + .013, s1 - .008, g1), skip='zZ', col=GREEN_D)
        K.box('flat', (cx - gx, s0 + .004, 1.88), (cx + gx, s1 - .004, 1.93), skip='xX', col=GREEN_D)


def candle(K, x, y, z, h=.12, r=.034, glass=True):
    K.lathe('flat', (x, y, z), [(r, 0), (r, h), (r * .8, h + .003), (0, h - .004)], 9, col=lin('efe6d0'))
    K.lights.append(((x, y, z + h + .022), 'flame', .05, K.group))


def bloom(K, c, out, r, col, rng):
    """One open rose: two rings of cupped petals round a tight bud."""
    out = out / np.linalg.norm(out)
    u = np.cross(out, [0, 0, 1.0] if abs(out[2]) < .9 else [1.0, 0, 0])
    u /= np.linalg.norm(u)
    v = np.cross(out, u)
    spin = rng.random() * 6.283
    for n, r0, r1, h0, h1, tone in ((5, .10, .62, .10, .52, .70), (6, .22, 1.0, -.10, .30, 1.0)):
        for i in range(n):
            a = spin + 6.283 * i / n + (.5 if n == 6 else 0)
            w = 3.1416 / n * 1.25
            d0 = math.cos(a) * u + math.sin(a) * v
            dl = math.cos(a - w) * u + math.sin(a - w) * v
            dr = math.cos(a + w) * u + math.sin(a + w) * v
            q = [c + (d0 * r0 + out * h0) * r, c + (dl * r1 * .78 + out * h1 * .9) * r, c + (d0 * r1 + out * h1) * r, c + (dr * r1 * .78 + out * h1 * .9) * r]
            nn = [out * .4 + d0 * .3, out * .7 + dl * .8, out * .8 + d0 * .8, out * .7 + dr * .8]
            nn = [k / np.linalg.norm(k) for k in nn]
            t = tone * rng.uniform(.88, 1.08)
            K.face('flat', q, nrm=nn, col=tuple(np.array(col) * t * (1, .93 if tone < 1 else 1, .90 if tone < 1 else 1)))


def bouquet(K, x, y, z, r, rng, cols, vase=None, n=26, leaf=True):
    if vase:
        vh, vr, vc = vase
        K.lathe('flat', (x, y, z), [(vr * .55, 0), (vr * .8, vh * .12), (vr, vh * .55), (vr * .72, vh * .9), (vr * .85, vh)], 10, col=vc, gloss=.6)
        z += vh
    c0 = np.array([x, y, z + r * .55])
    # dark leafy core so gaps between blooms read as depth
    K.ball('flat', c0, r * .74, 7, 5, col=tuple(np.array(lin('4a5c3a')) * .9), jitter=.12, rng=rng, squash=.82)
    for i in range(n):
        f = (i + .5) / n
        e = math.acos(1 - f * 1.42)
        t = i * 2.39996 + rng.uniform(-.10, .10)
        d = np.array([math.sin(e) * math.cos(t), math.sin(e) * math.sin(t), math.cos(e)])
        s = r * rng.uniform(.35, .45) * (26 / n) ** .32
        bloom(K, c0 + d * (r * rng.uniform(.74, .96)) * (1, 1, .82), d + rng.normal(0, .18, 3), s, cols[rng.integers(len(cols))], rng)
    if leaf:
        for i in range(n):
            t = rng.random() * 2 * math.pi
            d = np.array([math.cos(t), math.sin(t), rng.uniform(-.35, .75)])
            s = np.array([-d[1], d[0], 0])
            b = c0 + d * r * .72
            L = r * rng.uniform(.4, .72)
            c = tuple(np.array(lin('41603a')) * rng.uniform(.55, 1.15))
            nn = d * .6 + np.array([0, 0, .8])
            nn /= np.linalg.norm(nn)
            K.face('flat', [b, b + d * L * .5 - s * L * .24, b + d * L - np.array([0, 0, L * .2]), b + d * L * .5 + s * L * .24], nrm=np.repeat(nn[None], 4, 0), col=c)


FLOWERS = [lin('f3ead9'), lin('eed3cd'), lin('e2a9a8'), lin('f7f0e2'), lin('d98f92')]


def sill_props(K, cx, z, rng):
    side = rng.choice([-1, 1])
    y = .33
    bouquet(K, cx + side * .50, y + .02, z, .125, rng, FLOWERS, (.17, .05, lin('c9b48a')), 28)
    for i, dx in enumerate((-.56, -.40)):
        candle(K, cx + side * dx, y + .03 * i, z, .17 - .07 * i)


def wall(K, y=0.0):
    """Front wall in two charts so the photo stretch gets denser light texels."""
    def openings(xs):
        return [[(x, y, z) for x, z in hole(cx, WIN, WIN['sill'])] for cx in xs]
    low, high = 6.0, 9.05
    p = [(X0, y, WALK), (SPLIT, y, WALK), (SPLIT, y, low), (X0, y, low)]
    K.poly('brick', p, openings(PHOTO_X[:-1]), lm=84, facing=(0, -1, 0))
    d = [(x, y, z) for x, z in hole(0, DOOR, WALK + .001)]
    p = [(SPLIT, y, WALK), (X1, y, WALK), (X1, y, low), (4.3, y, low), (4.3, y, high), (-4.3, y, high), (-4.3, y, low), (SPLIT, y, low)]
    K.poly('brick', p, openings(PHOTO_X[-1:] + OTHER_X) + [d], lm=78, facing=(0, -1, 0))
    for s in (-1, 1):
        K.poly('brick', [(s * 4.3, 0, low), (s * 4.3, .4, low), (s * 4.3, .4, high), (s * 4.3, 0, high)], lm=24, facing=(s, 0, 0))
    K.poly('brick', [(X0, 0, WALK), (X0, 14, WALK), (X0, 14, low), (X0, 0, low)], lm=14, facing=(-1, 0, 0))


def corbel(K):
    for z0, z1, out in ((4.70, 4.77, .035), (4.90, 4.97, .085), (4.97, 5.05, .12)):
        K.box('brick', (X0, -out, z0), (X1, 0, z1), skip='xXY', lm=26)
    x = X0 + .05
    while x < X1 - .1:
        K.box('brick', (x, -.085, 4.79), (x + .1, 0, 4.90), skip='YZ')
        x += .2


def coping(K, xa, xb, z, r=.19):
    n = round((xb - xa) / .46)
    st = (xb - xa) / n
    yc = .2
    a = np.linspace(-.12, math.pi + .12, 9)
    for i in range(n):
        x0, x1 = xa + i * st, xa + (i + 1) * st
        for xs, rr in (((x0, x1 - .07), r), ((x1 - .075, x1), r + .022)):
            rings, nr = [], []
            for x in xs:
                nn = np.stack([np.zeros(9), -np.cos(a), np.sin(a)], 1)
                rings.append(np.array([x, yc, z]) + nn * rr * (1, 1.25, .8))
                nr.append(nn)
            K.ring_mesh('flat', rings, nr, closed=False, col=TERRA, gloss=.15, flip=True)
        # step between barrel and collar
        nn = np.stack([np.zeros(9), -np.cos(a), np.sin(a)], 1)
        c = np.array([x1 - .075, yc, z])
        K.ring_mesh('flat', [c + nn * r * (1, 1.25, .8), c + nn * (r + .022) * (1, 1.25, .8)], [np.repeat([[-1., 0, 0]], 9, 0)] * 2, closed=False, col=TERRA)


def star(K, x, z, r=.17):
    """Cast-iron anchor star, the kind on every old brick wall in the Square."""
    c = np.array([x, -.055, z])
    P = []
    for i in range(10):
        a = math.pi / 2 + i * math.pi / 5
        q = r if i % 2 == 0 else r * .42
        P.append(np.array([x + q * math.cos(a), -.012, z + q * math.sin(a)]))
    for i in range(10):
        q = [c, P[(i + 1) % 10], P[i]]
        if np.cross(q[1] - q[0], q[2] - q[0])[1] > 0:
            q = q[::-1]
        K.face('flat', q, col=IRON, gloss=.3)


def doorway(K, rng):
    o = DOOR
    hw = o['hw']
    reveal(K, hole(0, o, WALK), 0, .62, 'brick', 46)
    arch_ring(K, 0, o, -.016, lm=70, extra=.14, seg=26)
    K.cbox('flat', (-hw + .002, -.10, WALK - .02), (hw - .002, .6, WALK + .045), .015, skip='z', col=STONE)
    y0, y1 = .13, .27
    zt = 2.80
    for s in (-1, 1):
        a, b = sorted((s * (hw - .002), s * (hw - .13)))
        K.cbox('flat', (a, y0, WALK), (b, y1, 3.30), .012, skip='z' + ('X' if s > 0 else 'x'), col=GREEN, gloss=.35)
    K.cbox('flat', (-hw, y0 - .03, zt), (hw, y1, zt + .13), .014, col=GREEN, gloss=.35)
    K.cbox('flat', (-hw, y0 - .02, 3.30), (hw, y1, 3.40), .014, col=GREEN, gloss=.35)
    arc, *_ = arch_pts(0, hw - .002, o['spring'], o['rise'], 20)
    arc = [(x, z) for x, z in arc if z > 3.38]
    K.poly('flat', [(arc[0][0], .17, 3.38)] + [(x, .17, z) for x, z in arc] + [(arc[-1][0], .17, 3.38)], lm=60, col=MAROON, facing=(0, -1, 0))
    for i in range(1, 3):                       # transom posts
        x = -hw + .13 + (2 * hw - .26) * i / 3
        K.cbox('flat', (x - .05, y0, zt + .12), (x + .05, y1, 3.31), .01, skip='zZ', col=GREEN, gloss=.35)
    for i in range(3):
        a = -hw + .13 + (2 * hw - .26) * i / 3 + (.05 if i else 0)
        b = -hw + .13 + (2 * hw - .26) * (i + 1) / 3 - (.05 if i < 2 else 0)
        K.box('flat', ((a + b) / 2 - .014, y0 + .05, zt + .12), ((a + b) / 2 + .014, y1 - .04, 3.31), skip='zZ', col=GREEN_D)


def door_leaf(K, side):
    """One carriage door: red boards, green X, glazed top. Hinged on the outside edge."""
    W, z0, z1 = 1.815, WALK + .055, 2.795
    t0, t1 = .155, .225
    fx = lambda u: -side * u                     # u: 0 at the hinge → W at the meeting edge

    def bx(u0, u1, za, zb, y0=t0, y1=t1, c=.01, col=GREEN, gl=.35, skip=''):
        a, b = sorted((side * (1.82 - u0), side * (1.82 - u1)))
        K.cbox('flat', (a, y0, za), (b, y1, zb), c, skip=skip, col=col, gloss=gl)
    st = .105
    mid = W / 2
    for u0, u1 in ((0, st), (mid - .055, mid + .055), (W - st, W)):
        bx(u0, u1, z0, z1)
    for za, zb in ((z0, z0 + .17), (1.33, 1.47), (z1 - .12, z1)):
        for u0, u1 in ((st - .005, mid - .05), (mid + .05, W - st + .005)):
            bx(u0, u1, za, zb, t0 + .004, t1 - .004, .008)
    for u0, u1 in ((st, mid - .055), (mid + .055, W - st)):
        n = 5
        for i in range(n):                       # red boards
            a, b = u0 + (u1 - u0) * i / n, u0 + (u1 - u0) * (i + 1) / n
            bx(a + .004, b - .004, z0 + .16, 1.34, t0 + .03, t1 - .02, .006, RED, .25, 'zZ')
        bx(u0, u1, z0 + .16, 1.34, t1 - .024, t1 - .016, .001, lin('1a0d0b'), 0, 'xXzZY')
        # the X
        a0, a1 = np.array([u0, z0 + .165]), np.array([u1, 1.335])
        for p, q in ((a0, a1), (np.array([u0, 1.335]), np.array([u1, z0 + .165]))):
            d = (q - p) / np.linalg.norm(q - p)
            m = np.array([-d[1], d[0]]) * .042
            yy = t0 + .008 if p is a0 else t0 + .0095
            cs = [p + m, q + m, q - m, p - m]
            K.poly('flat', [(side * (1.82 - c[0]), yy, c[1]) for c in cs], col=GREEN, gloss=.35, facing=(0, -1, 0))
            for e in (m, -m):
                K.poly('flat', [(side * (1.82 - (p + e)[0]), yy, (p + e)[1]), (side * (1.82 - (q + e)[0]), yy, (q + e)[1]),
                                (side * (1.82 - (q + e)[0]), yy + .024, (q + e)[1]), (side * (1.82 - (p + e)[0]), yy + .024, (p + e)[1])],
                       col=GREEN, facing=(-side * e[0], 0, e[1]))
        c = (u0 + u1) / 2
        bx(c - .013, c + .013, 1.46, z1 - .115, t0 + .02, t1 - .02, .004, GREEN_D, .3, 'zZ')
    # pull
    u = W - .052
    x = side * (1.82 - u)
    K.tube('flat', [(x, t0 - .002, 1.12), (x, t0 - .055, 1.15), (x, t0 - .06, 1.30), (x, t0 - .055, 1.45), (x, t0 - .002, 1.48)], .012, 7, col=BRASS, gloss=.8)
    # strap hinges
    for z in (.52, 1.40, 2.62):
        a, b = sorted((side * 1.80, side * 1.36))
        K.cbox('flat', (a, t0 - .009, z - .024), (b, t0 + .002, z + .024), .004, skip='Y', col=IRON, gloss=.4)


def wall_lantern(K, x, z):
    y = -.20
    K.cbox('flat', (x - .05, -.02, z - .02), (x + .05, .0, z + .20), .006, col=IRON, gloss=.4)
    K.tube('flat', [(x, -.01, z + .16), (x, -.09, z + .24), (x, -.17, z + .22), (x, y, z + .13)], .011, 6, col=IRON, gloss=.4)
    lantern(K, (x, y, z - .22), .62)


def lantern(K, o, s=1.0):
    """Hexagonal street lantern head; o = bottom centre."""
    x, y, z = o
    K.lathe('flat', o, [(.05 * s, 0), (.115 * s, .03 * s), (.12 * s, .06 * s)], 6, col=IRON, gloss=.4, crease=.95)
    b, t, h = .115 * s, .175 * s, .40 * s
    for i in range(6):
        a = i * math.pi / 3
        c, d = math.cos(a), math.sin(a)
        K.tube('flat', [(x + b * c, y + b * d, z + .05 * s), (x + t * c, y + t * d, z + .05 * s + h)], .009 * s, 4, col=IRON)
    zt = z + .05 * s + h
    K.lathe('flat', (x, y, zt), [(.205 * s, -.01 * s), (.21 * s, .02 * s), (.15 * s, .10 * s), (.085 * s, .17 * s), (.045 * s, .20 * s), (.045 * s, .24 * s), (.018 * s, .27 * s), (.022 * s, .31 * s), (0, .37 * s)], 12, col=IRON, gloss=.4)
    K.lights.append(((x, y, z + .27 * s), 'lantern', s, K.group))


def lamp_post(K, x, y, z):
    K.lathe('flat', (x, y, z), [(.17, 0), (.17, .10), (.12, .16), (.10, .55), (.075, .62), (.06, .70), (.045, 1.0), (.038, 2.62), (.06, 2.66), (.06, 2.72), (.035, 2.76), (.04, 2.86)], 12, col=IRON, gloss=.4)
    lantern(K, (x, y, z + 2.86))


def gooseneck(K, x, z_top, z_wall):
    K.tube('flat', [(x, .02, z_wall), (x, -.05, z_wall + .16), (x, -.28, z_wall + .34), (x, -.62, z_wall + .34), (x, -.88, z_wall + .16), (x, -.92, z_top + .16)], .016, 7, col=IRON, gloss=.4)
    ax = (0, -.22, 1)
    o = np.array([x, -.92, z_top])
    K.lathe('flat', o, [(.20, -.02), (.185, .03), (.10, .10), (.05, .125), (.045, .18), (0, .19)], 14, axis=ax, col=GREEN_D, gloss=.5)
    K.lathe('flat', o, [(.05, .10), (.10, .09), (.18, .025), (.20, -.02)], 14, axis=ax, col=lin('e8dcc2'))
    K.lights.append((tuple(o + np.array([0, 0, .03])), 'shade', .16, K.group))


def topiary(K, x, y, z, h, rng):
    K.lathe('flat', (x, y, z), [(.17, 0), (.21, .05), (.25, .36), (.27, .38), (.27, .42), (.22, .42), (.22, .37), (0, .37)], 12, col=lin('3a3431'), gloss=.2)
    z += .40
    green = np.array(lin('2c4a2e'))
    n = 520
    for i in range(n):
        u = (i + .5) / n
        t = i * 2.39996
        r = .30 * (1 - u) ** .85 * rng.uniform(.62, 1.08)
        p = np.array([x + r * math.cos(t), y + r * math.sin(t), z + h * u * .98])
        d = np.array([math.cos(t), math.sin(t), rng.uniform(.1, .9)])
        d /= np.linalg.norm(d)
        s = np.array([-math.sin(t), math.cos(t), 0])
        L = rng.uniform(.07, .13)
        n0 = np.array([math.cos(t), math.sin(t), .45])
        n0 /= np.linalg.norm(n0)
        K.face('flat', [p - s * L * .3, p + d * L + s * L * .04, p + s * L * .3], nrm=np.repeat(n0[None], 3, 0), col=tuple(green * rng.uniform(.55, 1.35)))
    for i in range(34):
        u = (i + .5) / 34
        t = i * 2.1
        r = .315 * (1 - u) ** .85
        K.lights.append(((x + r * math.cos(t), y + r * math.sin(t), z + h * u * .98), 'fairy', .5, K.group))


def tree(K, x, y, z, rng, lit=True, size=1.0):
    bark = lin('3b2f28')

    def limb(p, d, L, r, lvl):
        n = (5, 4, 3, 2)[lvl]
        pts = [p]
        for i in range(n):
            d = d + rng.normal(0, .16 + .05 * lvl, 3) + np.array([0, 0, .06 * lvl])
            d /= np.linalg.norm(d)
            pts.append(pts[-1] + d * L / n)
        rad = np.linspace(r, r * (.62 if lvl < 3 else .3), n + 1)
        K.tube('flat', pts, rad, (7, 5, 4, 3)[lvl], col=bark)
        if lit and lvl in (0, 1, 2):
            m = (16, 12, 5)[lvl]
            for i in range(m):
                f = (i + rng.random()) / m * n
                k = min(int(f), n - 1)
                q = pts[k] + (pts[k + 1] - pts[k]) * (f - k)
                a = rng.random() * 6.283
                q = q + np.array([math.cos(a), math.sin(a), 0]) * rad[k] * 1.15
                K.lights.append((tuple(q), 'fairy', .8, K.group))
        if lvl == 3:
            return
        for i in range((5, 4, 4)[lvl]):
            k = n if i < 2 else rng.integers(max(1, n - 2), n + 1)
            a = rng.random() * 2 * math.pi + i * 2.4
            spread = (.75, .85, .95)[lvl]
            e = d * math.cos(spread) + np.array([math.cos(a), math.sin(a), rng.uniform(-.1, .35)]) * math.sin(spread)
            limb(pts[k], e / np.linalg.norm(e), L * rng.uniform(.62, .82), rad[k] * .66, lvl + 1)
    limb(np.array([x, y, z]), np.array([.02, 0, 1.0]), 2.3 * size, .15 * size, 0)


def rowhouse(K, x0, w, yf, face, floors, tint, rng, panes, roof='mansard'):
    """Second-Empire townhouse. face = -1 looks at -y (north side), +1 looks at +y."""
    n = (0, face, 0)
    g = WALK
    base = g + rng.uniform(.5, .9)
    fh = 3.35
    top = base + floors * fh + .25
    bays = 3
    dbay = rng.integers(0, 2) * 2
    bw = w / bays
    holes, wins = [], []
    ww = bw * .23
    for f in range(floors):
        for b in range(bays):
            cx = x0 + bw * (b + .5)
            if f == 0 and b == dbay:
                holes.append([(cx - .55, yf, base), (cx + .55, yf, base), (cx + .55, yf, base + 2.65), (cx - .55, yf, base + 2.65)])
                wins.append((cx, base + 2.3, .5, .28, 'door'))
                K.poly('flat', [(cx - .55, yf - face * .22, base), (cx + .55, yf - face * .22, base), (cx + .55, yf - face * .22, base + 2.0), (cx - .55, yf - face * .22, base + 2.0)], col=lin(['3a1d1a', '20302c', '1c2230'][rng.integers(3)]), facing=n)
                for i in range(4):             # stoop
                    zz = g + (base - g) * (4 - i) / 4
                    a, c = sorted((yf, yf + face * (.35 + .32 * (i + 1))))
                    K.box('flat', (cx - .75, a, g), (cx + .75, c, zz), skip='z', col=STONE)
                continue
            z0 = base + f * fh + .75
            h = 2.0 if f == 0 else 1.85
            holes.append([(cx - ww, yf, z0), (cx + ww, yf, z0), (cx + ww, yf, z0 + h), (cx - ww, yf, z0 + h)])
            wins.append((cx, z0 + h / 2, ww, h / 2, 'house'))
    K.poly('brick', [(x0, yf, g), (x0 + w, yf, g), (x0 + w, yf, top), (x0, yf, top)], holes, lm=15, col=tint, facing=n)
    for h in holes:
        a, b, c, d = h
        yb = yf - face * .22
        cx, cz = (a[0] + b[0]) / 2, (a[2] + c[2]) / 2
        for p, q in ((a, b), (b, c), (c, d), (d, a)):
            m = ((p[0] + q[0]) / 2 - cx, 0, (p[2] + q[2]) / 2 - cz)
            K.poly('flat', [p, q, (q[0], yb, q[2]), (p[0], yb, p[2])], col=CREAM, facing=(-m[0], 0, -m[2]))
    trim = [CREAM, lin('cdbfa2'), lin('7d8a80')][rng.integers(3)]
    for cx, cz, hw, hh, kind in wins:
        lit = kind == 'door' or rng.random() < .34
        panes.append(dict(c=(cx, yf - face * .20, cz), hw=hw, hh=hh, n=face, kind=kind, lit=bool(lit), seed=float(rng.random())))
        y0, y1 = sorted((yf, yf + face * .09))
        K.box('flat', (cx - hw - .13, y0, cz + hh), (cx + hw + .13, y1, cz + hh + .24), skip='Y' if face < 0 else 'y', col=trim)
        if kind == 'house':
            K.box('flat', (cx - hw - .08, y0, cz - hh - .1), (cx + hw + .08, y1, cz - hh), skip='Y' if face < 0 else 'y', col=trim)
            yb0, yb1 = sorted((yf - face * .15, yf - face * .19))
            K.box('flat', (cx - hw, yb0, cz - .03), (cx + hw, yb1, cz + .03), skip='xX', col=CREAM)
            K.box('flat', (cx - .02, yb0, cz - hh), (cx + .02, yb1, cz + hh), skip='zZ', col=CREAM)
    # bracketed cornice, slate mansard, dormers
    for za, zb, o in ((top, top + .16, .16), (top + .16, top + .30, .42), (top + .30, top + .36, .48)):
        y0, y1 = sorted((yf, yf + face * o))
        K.box('flat', (x0 - .02, y0, za), (x0 + w + .02, y1, zb), skip='Y' if face < 0 else 'y', col=trim)
    k = int(w / .55)
    for i in range(k):
        cx = x0 + w * (i + .5) / k
        y0, y1 = sorted((yf, yf + face * .34))
        K.box('flat', (cx - .05, y0, top - .16), (cx + .05, y1, top + .17), skip='Z', col=trim)
    slate = lin('30343c')
    zr = top + .36
    if roof == 'mansard':
        zr2 = zr + 2.5
        ys, yt = yf + face * .10, yf - face * .85
        K.poly('flat', [(x0, ys, zr), (x0 + w, ys, zr), (x0 + w, yt, zr2), (x0, yt, zr2)], lm=10, col=slate, gloss=.2, facing=(0, face, .3))
        for i in range(2):
            cx = x0 + w * (.28 + .44 * i)
            y0, y1 = sorted((yf + face * .02, yf - face * 1.0))
            K.box('flat', (cx - .5, y0, zr + .35), (cx + .5, y1, zr + 1.95), skip='z', col=trim)
            K.poly('flat', [(cx - .62, yf + face * .10, zr + 1.95), (cx + .62, yf + face * .10, zr + 1.95), (cx, yf + face * .10, zr + 2.38)], col=trim, facing=n)
            for s in (-1, 1):
                K.poly('flat', [(cx + s * .62, yf + face * .10, zr + 1.95), (cx, yf + face * .10, zr + 2.38), (cx, yf - face * 1.0, zr + 2.38), (cx + s * .62, yf - face * 1.0, zr + 1.95)], col=slate, facing=(s, 0, 1))
            panes.append(dict(c=(cx, yf + face * .03, zr + 1.1), hw=.33, hh=.6, n=face, kind='house', lit=bool(rng.random() < .3), seed=float(rng.random())))
        zt = zr2
        K.poly('flat', [(x0, yt, zr2), (x0 + w, yt, zr2), (x0 + w, yt - face * 6, zr2), (x0, yt - face * 6, zr2)], col=slate, facing=(0, 0, 1))
        for xs, s in ((x0, -1), (x0 + w, 1)):
            K.poly('brick', [(xs, yf, g), (xs, yf - face * 7, g), (xs, yf - face * 7, zr), (xs, yf, zr)], lm=5, col=tint, facing=(s, 0, 0))
            K.poly('flat', [(xs, ys, zr), (xs, yf - face * 7, zr), (xs, yf - face * 7, zr2), (xs, yt, zr2)], col=slate, facing=(s, 0, 0))
    cx = x0 + (w - .5 if rng.random() < .5 else .5)
    y0, y1 = sorted((yf - face * 2.2, yf - face * 3.0))
    K.box('brick', (cx - .35, y0, zr), (cx + .35, y1, zr + 4.0), skip='z', col=tint)


def build(K):
    rng = np.random.default_rng(1874)
    panes = []
    # ── ground ──
    R0, R1 = -84.0, 96.0
    K.poly('asphalt', [(R0, -12.6, 0), (-26, -12.6, 0), (-26, -4.2, 0), (R0, -4.2, 0)], lm=17, facing=(0, 0, 1))
    K.poly('asphalt', [(-26, -12.6, 0), (22, -12.6, 0), (22, -4.2, 0), (-26, -4.2, 0)], lm=24, facing=(0, 0, 1))
    K.poly('asphalt', [(22, -12.6, 0), (R1, -12.6, 0), (R1, -4.2, 0), (22, -4.2, 0)], lm=8, facing=(0, 0, 1))
    K.poly('pavers', [(-27, -4.05, WALK), (20, -4.05, WALK), (20, 0, WALK), (-27, 0, WALK)], lm=40, facing=(0, 0, 1))
    K.poly('pavers', [(R0, -4.05, WALK), (-27, -4.05, WALK), (-27, 2.2, WALK), (R0, 2.2, WALK)], lm=14, facing=(0, 0, 1))
    K.poly('pavers', [(20, -4.05, WALK), (R1, -4.05, WALK), (R1, 2.2, WALK), (20, 2.2, WALK)], lm=7, facing=(0, 0, 1))
    K.poly('pavers', [(R0, -18, WALK), (R1, -18, WALK), (R1, -12.75, WALK), (R0, -12.75, WALK)], lm=9, facing=(0, 0, 1))
    x = R0
    while x < R1:
        K.cbox('flat', (x + .006, -4.22, -.02), (x + 1.994, -4.05, WALK + .004), .02, skip='zY', col=CURB, gloss=.3)
        K.cbox('flat', (x + .006, -12.75, -.02), (x + 1.994, -12.58, WALK + .004), .02, skip='zy', col=CURB, gloss=.3)
        x += 2.0

    # ── SqWires ──
    wall(K)
    corbel(K)
    for cx in PHOTO_X:
        window(K, cx, True, rng)
    for cx in OTHER_X:
        window(K, cx, False, rng)
        gx, g0, g1 = GLASS
        panes.append(dict(c=(cx, .19, (g0 + g1) / 2), hw=gx, hh=(g1 - g0) / 2, n=-1, kind='curtain', lit=True, seed=float(rng.random())))
    coping(K, X0, -4.33, 6.02)
    coping(K, 4.33, X1, 6.02)
    coping(K, -4.42, 4.42, 9.07)
    for x in (-23.4, -18.55, -15.25, -11.95, -8.65, 5.35, 8.65, 11.95, 15.25):
        star(K, x, 4.28)
    doorway(K, rng)
    for side, g in ((-1, 'doorL'), (1, 'doorR')):
        K.group = g
        door_leaf(K, side)
    K.group = 'main'
    hw = DOOR['hw']
    for i in range(3):
        w3 = (2 * hw - .26) / 3
        cx = -hw + .13 + w3 * (i + .5)
        panes.append(dict(c=(cx, .22, 3.115), hw=w3 / 2 - .04, hh=.19, n=-1, kind='transom', lit=True, seed=.5))
    for side in (-1, 1):
        for u in ((.105 + .8525) / 2, (.9625 + 1.71) / 2):
            panes.append(dict(c=(side * (1.82 - u), .20, 2.07), hw=.374, hh=.605, n=-1, kind='doorglass', lit=True, seed=.5, group='doorL' if side < 0 else 'doorR'))
    # sign, brackets for the spear, lights over it
    sw, z0, z1 = 3.0, 6.35, 7.85
    K.poly('sign', [(-sw, -.05, z0), (sw, -.05, z0), (sw, -.05, z1), (-sw, -.05, z1)], lm=90, uv=[(0, 0), (1, 0), (1, 1), (0, 1)], facing=(0, -1, 0))
    K.box('flat', (-sw - .05, -.045, z0 - .05), (sw + .05, 0, z1 + .05), skip='Y', col=IRON, gloss=.3)
    for x in (-1.35, 1.35):
        K.cbox('flat', (x - .05, -.02, SPEAR_Z - .22), (x + .05, 0, SPEAR_Z + .12), .006, col=IRON, gloss=.4)
        K.tube('flat', [(x, -.01, SPEAR_Z - .14), (x, -.10, SPEAR_Z - .15), (x, -.19, SPEAR_Z - .12), (x, -.235, SPEAR_Z - .03), (x, -.24, SPEAR_Z + .05)], .02, 7, col=IRON, gloss=.4, cap=True)
    for x in (-2.35, 0, 2.35):
        gooseneck(K, x, 9.02, 9.0)
    wall_lantern(K, -2.62, 2.35)
    wall_lantern(K, 2.62, 2.35)
    topiary(K, -2.42, -.52, WALK, 1.25, rng)
    topiary(K, 2.42, -.52, WALK, 1.25, rng)

    # ── street furniture ──
    near = [-76, -66, -56, -46.5, -37, -28, -18.55, -8.65, 8.65, 18.2, 28, 38, 48, 60, 74, 90]
    far = [-71, -61, -51, -41.5, -32, -22, -12, -3.2, 3.2, 12, 22, 33, 43, 54, 67, 82]
    for x in near:
        lamp_post(K, x, -3.55, WALK)
    for x in far:
        lamp_post(K, x, -13.25, WALK)
    for i, x in enumerate((-71, -61, -51, -41.5, -32.5, 23, 33.5, 44)):
        tree(K, x, -2.9, WALK, rng, lit=x < 40, size=rng.uniform(.95, 1.2))
    for x in (-66, -56, -46, -36.5, -27, 27.5, 38):
        tree(K, x, -13.9, WALK, rng, lit=x < 30, size=rng.uniform(.95, 1.2))

    # ── string lights over the patio ──
    wire = lin('0c0c0d')
    hooks = [-23.6, -18.55, -13.6 + 1.65, -8.65, -5.35, 5.35, 8.65, 11.95, 15.25]
    pole = [(-28, 3.35), (-18.55, 3.35), (-8.65, 3.35), (8.65, 3.35), (18.2, 3.35)]
    spans = []
    for a, b in (((-28, -3.55, 3.5), (-23.6, -.06, 4.45)), ((-23.6, -.06, 4.45), (-18.55, -3.55, 3.5)), ((-18.55, -3.55, 3.5), (-13.6, -.06, 4.45)),
                 ((-13.6, -.06, 4.45), (-8.65, -3.55, 3.5)), ((-8.65, -3.55, 3.5), (-3.9, -.06, 4.45)),
                 ((3.9, -.06, 4.45), (8.65, -3.55, 3.5)), ((8.65, -3.55, 3.5), (13.4, -.06, 4.45)), ((13.4, -.06, 4.45), (18.2, -3.55, 3.5)),
                 ((-23.6, -.06, 4.45), (-13.6, -.06, 4.45)), ((-13.6, -.06, 4.45), (-3.9, -.06, 4.45)), ((3.9, -.06, 4.45), (13.4, -.06, 4.45)),
                 ((-3.9, -.07, 4.45), (3.9, -.07, 4.45)),
                 ((-28, -3.55, 3.5), (-18.55, -3.55, 3.5)), ((-18.55, -3.55, 3.5), (-8.65, -3.55, 3.5))):
        L = np.linalg.norm(np.subtract(b, a))
        p = catenary(a, b, .055 * L, 14)
        K.tube('flat', p, .007, 3, col=wire)
        n = int(L / .46)
        for i in range(n):
            t = (i + .5) / n
            q = np.array(a) + (np.array(b) - np.array(a)) * t
            q[2] -= 4 * .055 * L * t * (1 - t) + .07
            K.lights.append((tuple(q), 'string', 1.0, K.group))

    # festoons across the street on the way in
    for k, x in enumerate((-71, -63.5, -56, -49, -42, -35, -28.5)):
        a, b = (x, 2.1, 6.3 + .3 * (k % 2)), (x + 1.2, -17.9, 6.3)
        L = np.linalg.norm(np.subtract(b, a))
        K.tube('flat', catenary(a, b, 1.15, 18), .009, 3, col=wire)
        n = int(L / .55)
        for i in range(n):
            t = (i + .5) / n
            q = np.array(a) + (np.array(b) - np.array(a)) * t
            q[2] -= 4 * 1.15 * t * (1 - t) + .08
            K.lights.append((tuple(q), 'festoon', 1.25, K.group))

    # ── the Square's townhouses ──
    tints = [(1, 1, 1), (.72, .62, .60), (1.25, 1.2, 1.12), (.8, .9, 1.0), (1.1, .85, .7), (.62, .66, .66)]
    x = R0
    i = 0
    while x < X0 - 7.5:
        w = rng.uniform(6.6, 7.8)
        w = min(w, X0 - .6 - x)
        rowhouse(K, x, w, 2.2, -1, 2 + (i % 3 == 1), tints[(i * 5 + 1) % 6], rng, panes)
        x += w + rng.uniform(.0, .9)
        i += 1
    x = X1 + 2.4
    while x < R1 - 6:
        w = rng.uniform(6.6, 7.8)
        rowhouse(K, x, w, 2.2, -1, 2 + (i % 3 == 1), tints[(i * 5 + 1) % 6], rng, panes)
        x += w + rng.uniform(.0, .9)
        i += 1
    x = R0
    while x < R1 - 6:
        w = rng.uniform(6.6, 7.8)
        rowhouse(K, x, w, -18.0, 1, 2 + (i % 3 == 1), tints[(i * 5 + 2) % 6], rng, panes)
        x += w + rng.uniform(.0, .9)
        i += 1
    return panes


PHOTOS = ['dublin', 'guinness', 'hot-chocolate', 'causeway-camera', 'causeway-kiss', 'ring']


def light_up(K, panes, light, bg, C):
    """Lamps for baking. `lamps` switch on behind the spear, `base` is the moon."""
    import bpy
    base = bpy.data.collections['base']
    W = C['WARM']
    for i, (p, kind, s, g) in enumerate(K.lights):
        if kind == 'lantern':
            light('POINT', p, 150 if s > .9 else 34, W, .05)
        elif kind == 'shade':
            light('SPOT', p, 420, (1, .66, .36), .07, direction=(0, .42, -1), spot=(math.radians(128), .7))
        elif kind == 'flame':
            light('POINT', p, 1.6, C['CANDLE'], .015)
        elif kind == 'string':
            light('POINT', p, 5.0, W, .03)
        elif kind == 'festoon' and i % 2 == 0:
            light('POINT', p, 14, W, .04)
        elif kind == 'fairy' and i % 5 == 0:
            light('POINT', p, .9, W, .02)
    gx, g0, g1 = GLASS
    for cx in PHOTO_X:
        light('AREA', (cx, .50, (g0 + g1) / 2), 34, (1, .78, .54), 1.5, (0, -1, 0), size_y=1.8)
        light('AREA', (cx, .30, g1 - .02), 9, W, 1.2, (0, .15, -1), size_y=.12)
    for p in panes:
        k = p['kind']
        c = Vector(p['c']) + Vector((0, .04 * p['n'], 0))
        if k == 'curtain':
            light('AREA', c, 20, W, 1.3, (0, -1, 0), size_y=1.7)
        elif k == 'transom':
            light('AREA', c, 5, W, 1.0, (0, -1, 0), size_y=.3)
        elif k == 'doorglass':
            light('AREA', c, 4, W, .6, (0, -1, 0), size_y=1.0)
        elif p['lit']:
            light('AREA', c, 10, W, p['hw'] * 1.6, (0, p['n'], 0), size_y=p['hh'] * 1.6)
    light('SUN', (0, 0, 30), .16, (.55, .70, 1.0), math.radians(3), direction=(-.55, .75, -.85), coll=base)
    bg.inputs[0].default_value = (.022, .040, .085, 1)
    bg.inputs[1].default_value = .55
    # photo panes only matter for previews; the site draws them itself
    for cx, name in zip(PHOTO_X, PHOTOS):
        panes.append(dict(c=(cx, .585, (g0 + g1) / 2), hw=.92, hh=1.1, n=-1, kind='photo', photo=name, lit=True, seed=0.))


P = (585, 1266)
CAMS = {   # position, look-at, vertical fov, resolution, exposure
    'street': ((-61, -8.4, 1.35), (10, -7.0, 3.4), 66, P, 0.6),
    'track': ((-10.3, -2.75, 1.85), (-10.3, 0, 1.95), 66, P, 0.6),
    'poster': ((0, -13.2, 1.55), (0, 0, 4.35), 66, P, 0.6),
    'wide': ((0, -13.6, 1.7), (0, 0, 3.75), 42, (1440, 810), 0.6),
    'door': ((0.6, -4.2, 1.7), (0, 0, 2.0), 62, P, 0.6),
}
