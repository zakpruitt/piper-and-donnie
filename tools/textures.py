"""Procedural, tileable surface textures for the 3D world (no downloads, no scans).

    python tools/textures.py <out_dir> [name ...]

Writes <name>_c.png (albedo) and <name>_n.png (RG = normal xy, B = height) per
surface. Everything wraps: noise is filtered in the frequency domain and the
layouts repeat on the tile edge.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi


# ── helpers ─────────────────────────────────────────────────────────────
def noise(shape, scale, seed, power=2.2, aniso=(1.0, 1.0)):
    """Tileable fractal noise, 0..1. scale = feature count across the tile."""
    h, w = shape
    rng = np.random.default_rng(seed)
    fy = np.fft.fftfreq(h)[:, None] * h * aniso[0]
    fx = np.fft.rfftfreq(w)[None, :] * w * aniso[1]
    f = np.sqrt(fy**2 + fx**2)
    amp = 1.0 / (1.0 + (f / scale) ** power)
    amp[0, 0] = 0
    spec = amp * np.exp(2j * np.pi * rng.random(amp.shape))
    n = np.fft.irfft2(spec, s=(h, w))
    n -= n.mean()
    n /= n.std() * 5 + 1e-9
    return np.clip(n + 0.5, 0, 1)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def lin(rgb):
    c = np.asarray(rgb, float) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055)


def blur(a, s):
    return ndi.gaussian_filter(a, s, mode='wrap')


def normal_from(height, metres, strength=1.0):
    """height in metres, tile width in metres → unit normal xy."""
    px = metres / height.shape[1]
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * px) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * px) * strength
    inv = 1 / np.sqrt(dx**2 + dy**2 + 1)
    return -dx * inv, dy * inv  # +y up


def save(out, name, albedo, height, metres, size, strength=1.0):
    nx, ny = normal_from(height, metres, strength)
    hn = (height - height.min()) / (np.ptp(height) + 1e-9)
    n = np.stack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, hn], -1)

    def shrink(a):
        k = a.shape[1] // size[0]
        return a.reshape(a.shape[0] // k, k, a.shape[1] // k, k, -1).mean((1, 3)) if k > 1 else a

    c8 = (srgb(shrink(albedo)) * 255 + 0.5).astype(np.uint8)
    n8 = (np.clip(shrink(n), 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(c8).save(out / f'{name}_c.png')
    Image.fromarray(n8).save(out / f'{name}_n.png')
    print(name, c8.shape, flush=True)


# ── brickwork ───────────────────────────────────────────────────────────
PALETTE = [  # weight, sRGB – read off the real facade
    (0.28, (156, 88, 70)), (0.26, (138, 76, 62)), (0.16, (118, 64, 55)),
    (0.10, (170, 108, 86)), (0.10, (110, 74, 64)), (0.05, (84, 60, 55)), (0.05, (182, 128, 104)),
]


def lay_bricks(S, W, rows, cols_of_row, row_h, seed, joint=0.0105, round_=0.0045):
    """S: px, W: tile metres. Returns per-pixel signed edge distance (m), brick id, local uv."""
    h, w = S
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w]
    ppm = w / W
    xm, ym = (x + 0.5) / ppm, (y + 0.5) / ppm
    # wander the edges so nothing is ruler-straight
    wob = 0.0032
    xm = xm + (noise(S, 60, seed + 1) - 0.5) * wob * 2 + (noise(S, 9, seed + 2) - 0.5) * wob
    ym = ym + (noise(S, 60, seed + 3) - 0.5) * wob * 2 + (noise(S, 7, seed + 4) - 0.5) * wob
    H = rows * row_h
    ym = np.mod(ym, H)
    r = np.clip((ym / row_h).astype(int), 0, rows - 1)
    d = np.full(S, -1.0)
    bid = np.zeros(S, int)
    lu = np.zeros(S)
    lv = np.zeros(S)
    base = 0
    for i in range(rows):
        n, off = cols_of_row(i)
        bw = W / n
        m = r == i
        u = np.mod(xm[m] - off * bw, W)
        c = np.clip((u / bw).astype(int), 0, n - 1)
        jx = rng.uniform(-0.0016, 0.0016, n)[c]
        jy = rng.uniform(-0.0013, 0.0013, n)[c]
        sw = rng.uniform(-0.002, 0.0012, n)[c]
        rot = rng.uniform(-0.007, 0.007, n)[c]
        cx = u - (c + 0.5) * bw - jx
        cy = ym[m] - (i + 0.5) * row_h - jy
        px, py = cx + rot * cy, cy - rot * cx
        hx, hy = (bw - joint) / 2 + sw / 2, (row_h - joint) / 2
        qx, qy = np.abs(px) - hx + round_, np.abs(py) - hy + round_
        sd = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - round_
        d[m] = -sd
        bid[m] = base + c
        lu[m] = px / hx
        lv[m] = py / hy
        base += n
    return d, bid, lu, lv, base


def brick_surface(S, W, layout, seed, mortar=(158, 146, 130), palette=PALETTE, grime=0.5, wash=0.5):
    d, bid, lu, lv, nb = layout
    rng = np.random.default_rng(seed + 50)
    wts = np.array([p[0] for p in palette])
    cols = lin([p[1] for p in palette])
    pick = rng.choice(len(palette), nb, p=wts / wts.sum())
    col = cols[pick] * rng.uniform(0.82, 1.16, (nb, 1)) * rng.uniform(0.95, 1.05, (nb, 3))
    fine = noise(S, 260, seed + 5, 1.2)
    mid = noise(S, 70, seed + 6, 1.8)
    big = noise(S, 5, seed + 7, 2.4)
    streak = noise(S, 24, seed + 8, 2.0, (0.35, 1.6))

    face = smooth(0.0, 0.0042, d)
    chips = smooth(0.62, 0.78, noise(S, 95, seed + 9, 1.8)) * smooth(0.02, 0.0, d)
    pits = smooth(0.70, 0.86, noise(S, 150, seed + 10, 1.5))
    face_h = face * (1 - 0.75 * chips)
    lift = rng.uniform(-0.0016, 0.0016, nb)[bid]
    height = face_h * (0.0085 + lift) + face * ((mid - 0.5) * 0.0026 + (fine - 0.5) * 0.0011 - pits * 0.0016)
    height += (1 - face) * (noise(S, 200, seed + 11, 1.4) - 0.5) * 0.0024

    a = col[bid]
    # kiln shading: ends and one edge fired darker on some bricks
    fired = rng.random(nb)[bid]
    dark_end = smooth(0.35, 1.0, np.abs(lu + (rng.random(nb)[bid] - 0.5))) * (fired > 0.55)
    a = a * (1 - 0.35 * dark_end)[..., None]
    a = a * (0.72 + 0.56 * mid)[..., None] * (0.86 + 0.28 * fine)[..., None]
    a = mix(a, a * lin((150, 120, 112)) * 2.0, (pits * 0.6)[..., None])
    m = lin(mortar) * (0.62 + 0.6 * noise(S, 120, seed + 12, 1.4))[..., None]
    alb = mix(m, a, face_h[..., None])
    # lime bloom + soot, both patchy
    bloom = smooth(0.58, 0.86, noise(S, 14, seed + 13, 1.7)) * smooth(0.35, 0.7, fine)
    alb = mix(alb, lin((190, 172, 156)), (bloom * 0.30 * wash)[..., None])
    alb = alb * (1 - grime * 0.42 * smooth(0.42, 0.85, big * 0.55 + streak * 0.45))[..., None]
    # contact darkening in the joints
    occ = np.clip((blur(height, 5) - height) / 0.004, 0, 1)
    alb = alb * (1 - 0.55 * occ)[..., None]
    return alb, height


def brick(out):
    S = (2048, 2048)
    W, rows = 2.556, 36
    rh = W / 36

    def cols(i):
        return (24, 0.25) if i % 6 == 5 else (12, 0.5 * (i % 2))
    a, h = brick_surface(S, W, lay_bricks(S, W, rows, cols, rh, 11), 11)
    save(out, 'brick', a, h, W, (1024, 1024))


def rowlock(out):
    """Bricks on end, for the arches: 24 across, 4 rings."""
    S = (512, 2048)
    W = 24 * 0.0687
    rh = W / 4 / 4
    a, h = brick_surface(S, W, lay_bricks(S, W, 4, lambda i: (24, 0.5 * (i % 2)), rh, 31), 31, grime=0.35)
    save(out, 'rowlock', a, h, W, (1024, 256))


def pavers(out):
    """Herringbone clay pavers, worn and wet."""
    n = 2048
    S = (n, n)
    U = 16                      # grid cells (0.1 m each) across the tile
    W = U * 0.1
    y, x = np.mgrid[0:n, 0:n]
    wob = 0.0026
    gx = (x + 0.5) / n * U + (noise(S, 40, 71) - 0.5) * wob * 20 + (noise(S, 8, 72) - 0.5) * wob * 10
    gy = (y + 0.5) / n * U + (noise(S, 40, 73) - 0.5) * wob * 20 + (noise(S, 8, 74) - 0.5) * wob * 10
    ix, iy = np.floor(gx).astype(int), np.floor(gy).astype(int)
    k = np.mod(ix - iy, 4)       # classic 2x1 herringbone: 0,1 = horizontal pair, 2,3 = vertical pair
    horiz = k < 2
    ox = np.where(horiz, ix - k, ix)
    oy = np.where(horiz, iy, iy - (3 - k))
    lx = gx - ox
    ly = gy - oy
    hw = np.where(horiz, 1.0, 0.5)
    hh = np.where(horiz, 0.5, 1.0)
    bid = (np.mod(ox, U) * U + np.mod(oy, U)).astype(int)
    rng = np.random.default_rng(75)
    px = (lx - hw) + rng.uniform(-0.012, 0.012, U * U)[bid]
    py = (ly - hh) + rng.uniform(-0.012, 0.012, U * U)[bid]
    j, rd = 0.035, 0.07
    qx, qy = np.abs(px) - hw + j + rd, np.abs(py) - hh + j + rd
    sd = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - rd
    d = -sd * 0.1
    pal = [(0.4, (124, 66, 52)), (0.3, (106, 56, 46)), (0.2, (136, 80, 62)), (0.1, (84, 52, 46))]
    a, h = brick_surface(S, W, (d, bid, px / hw, py / hh, U * U), 77, mortar=(72, 64, 54), palette=pal, grime=0.7, wash=0.15)
    tilt = rng.normal(0, 0.0022, (U * U, 2))
    face = smooth(0.0, 0.004, d)
    h = h * 0.75 + face * (tilt[bid, 0] * px + tilt[bid, 1] * py)
    save(out, 'pavers', a, h, W, (1024, 1024))


def asphalt(out):
    S = (2048, 2048)
    W = 3.2
    grit = noise(S, 420, 91, 1.6)
    stone = smooth(0.52, 0.72, noise(S, 300, 92, 2.6))
    mid = noise(S, 40, 93, 1.8)
    big = noise(S, 4, 94, 2.2)
    ridge = 1 - np.abs(noise(S, 7, 95, 1.55) - 0.5) * 2
    crack = smooth(0.985, 0.998, ridge) * smooth(0.45, 0.62, noise(S, 3, 96, 2.4))
    h = stone * 0.0016 + grit * 0.0010 + (mid - 0.5) * 0.0035 + (big - 0.5) * 0.012 - crack * 0.006
    g = 0.022 + 0.020 * grit + 0.030 * stone * grit + 0.010 * (big - 0.5)
    a = g[..., None] * np.array([1.0, 0.98, 0.97])
    a = a * (1 - 0.65 * crack)[..., None]
    save(out, 'asphalt', a, h, W, (1024, 1024), 0.8)


# ── timber ──────────────────────────────────────────────────────────────
def grain(S, seed, rings=26, wander=0.05):
    """Long grain running along x."""
    h, w = S
    y = (np.arange(h)[:, None] + 0.5) / h
    warp = (noise(S, 3, seed, 2.2, (1.0, 2.2)) - 0.5) * wander * 5 + (noise(S, 14, seed + 1, 2.0, (0.8, 5)) - 0.5) * wander
    v = (y + warp) * rings
    ring = 0.5 + 0.5 * np.sin(2 * np.pi * v)
    fibre = noise(S, 240, seed + 2, 1.1, (0.55, 14))
    return ring, fibre


def boards(out, name, seed, n, W, dark, light, gap, size, rough=1.0, stagger=2):
    S = (2048, 2048)
    ring, fibre = grain(S, seed, rings=30, wander=0.014)
    rng = np.random.default_rng(seed + 9)
    h, w = S
    y, x = np.mgrid[0:h, 0:w]
    v = (y + 0.5) / h * n
    row = np.minimum(v.astype(int), n - 1)
    lv = v - row
    shift = rng.integers(0, w, n)
    cut = rng.random((n, stagger))
    ring = np.take_along_axis(ring, np.mod(x + shift[row], w), 1)
    fibre = np.take_along_axis(fibre, np.mod(x + shift[row], w), 1)
    u = (x + 0.5) / w
    seg = np.zeros(S, int)
    dcut = np.full(S, 1.0)
    for s in range(stagger):
        c = cut[row, s]
        seg += u > c
        dcut = np.minimum(dcut, np.minimum(np.abs(u - c), 1 - np.abs(u - c)))
    seg = np.mod(seg, stagger)
    tone = rng.uniform(0.62, 1.25, (n, stagger))[row, seg]
    edge = np.minimum(np.minimum(lv, 1 - lv) * W / n, dcut * W)
    face = smooth(gap * 0.35, gap, edge)
    t = np.clip(0.28 + 0.30 * ring + 0.75 * (fibre - 0.5) + 0.25 * (noise(S, 5, seed + 3) - 0.5), 0, 1)
    a = mix(lin(dark), lin(light), t[..., None]) * tone[..., None]
    a = a * mix(0.08, 1.0, face)[..., None]
    ht = face * 0.004 + (ring - 0.5) * 0.0006 * rough + (fibre - 0.5) * 0.0012 * rough + rng.uniform(-0.0006, 0.0006, n)[row]
    save(out, name, a, ht, W, size)


def timber(out):
    """Rough-sawn old-growth posts and beams; grain along x."""
    S = (1024, 2048)
    ring, fibre = grain(S, 141, rings=12, wander=0.045)
    big = noise(S, 5, 142, 2.0, (1.0, 2.0))
    ridge = 1 - np.abs(noise(S, 10, 143, 1.6, (0.9, 7)) - 0.5) * 2
    check = smooth(0.955, 0.995, ridge)
    saw = 0.5 + 0.5 * np.sin(2 * np.pi * (np.arange(2048)[None, :] / 2048 * 90 + 0.5 * noise(S, 4, 144)))
    t = np.clip(0.18 + 0.42 * ring + 0.55 * (fibre - 0.5) + 0.5 * (big - 0.5), 0, 1)
    a = mix(lin((74, 44, 26)), lin((168, 110, 68)), t[..., None])
    a = a * (1 - 0.8 * check)[..., None] * (0.92 + 0.08 * saw)[..., None]
    h = (ring - 0.5) * 0.0016 + (fibre - 0.5) * 0.0024 + saw * 0.0006 - check * 0.007
    save(out, 'timber', a, h, 2.4, (1024, 512))


ALL = {
    'brick': brick, 'rowlock': rowlock, 'pavers': pavers, 'asphalt': asphalt, 'timber': timber,
    'floor': lambda o: boards(o, 'floor', 161, 12, 1.8, (40, 24, 16), (112, 70, 44), 0.0035, (1024, 1024)),
    'ceil': lambda o: boards(o, 'ceil', 181, 10, 2.2, (46, 32, 22), (112, 78, 52), 0.006, (512, 512), 1.6),
}

if __name__ == '__main__':
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for name in (sys.argv[2:] or ALL):
        ALL[name](out)
