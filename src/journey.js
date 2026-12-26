// The choreography. One take, in two halves:
//   outside(s)      down the street, past the windows, back to face the doors
//   inside(u, q)    through the doors and up the room; q then follows the page scroll
// Both are pure functions of their clock, so the shot can be paused, scrubbed or rewound.
import { V, M, clamp, mix, seg, smooth, ease, curve } from './gl.js';
import { PHOTOS } from './world.js';

const WIN_X = [-20.2, -16.9, -13.6, -10.3, -7.0, -3.7];
const BEAT = 1.2, PACE = 3.3 / BEAT;                // from one window to the next: seconds, metres a second
export const WIN_S = WIN_X.map((_, i) => 4.6 + i * BEAT);
const PASS = WIN_S[5];
export const LOCK = PASS + 2.2;                     // slams home above the sign
export const OUT_END = LOCK + 1;
const LOOSE = LOCK - 0.95;                          // where it stops climbing and starts to whirl
export const CATCH = 0.8;                           // how long a picture takes to fill, from the tip reaching it to the last of the glow
export const FILL = 1.24 / PACE / CATCH;            // how far into that the tip is all the way across
const STIR = 0.55;                                  // seconds after the password that the light in it reaches the tip
export const WAKE = 0.95;                           // that it tears itself off the wall
export const DOORS = 1.85;                          // that the doors swing open
export const SILL = 2.28;                           // and that it goes through them
export const WRITE = [4.3, 7];                       // seconds spent writing their names
export const FREE = 6.2;                            // the page can scroll
export const IN_END = 8.3;
const SIGN = [0, -0.25, 8.42], HUNG = 4.35;         // on its brackets, and how long it is there
const HOVER = [0, -2.8, 8.7];                       // where it draws back for the blow
const START_X = -66, LANE = -8.4;
const SPEAR = 3.2;
const FRAME = 4.2;                                  // how far light runs to get round a window
const WALL = 27;                                    // end of the hall

// quaternion helpers (x, y, z, w) just for the spear
const Q = {
  fromBasis(x, y, z) {
    const t = x[0] + y[1] + z[2];
    let q;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
    else if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
    else if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
    else { const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]; }
    return q;
  },
  slerp(a, b, t) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (d < 0) { b = b.map((v) => -v); d = -d; }
    if (d > 0.9995) { const r = a.map((v, i) => mix(v, b[i], t)), l = Math.hypot(...r); return r.map((v) => v / l); }
    const o = Math.acos(d), s = Math.sin(o), p = Math.sin((1 - t) * o) / s, q = Math.sin(t * o) / s;
    return a.map((v, i) => v * p + b[i] * q);
  },
  // `q`, then swung by `a` in the plane of the wall (up at the tip end when it points left)
  swing([x, y, z, w], a) { const s = Math.sin(a / 2), c = Math.cos(a / 2); return [c * x + s * z, c * y + s * w, c * z - s * x, c * w - s * y]; },
  axes([x, y, z, w]) {
    return [[1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)], [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)], [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]];
  },
};
// orientation from where the tip points and which way the wings lie
const aim = (dir, wing) => { const x = V.mul(V.norm(dir), -1), y = V.norm(V.mad(wing, x, -V.dot(wing, x))); return Q.fromBasis(x, y, V.cross(x, y)); };
const LEFT = aim([-1, 0, 0], [0, 0, 1]);        // as on the logo

// A smooth line through the air. The spear rides it like a train, tip and tail both on the line,
// and its wings keep their bearing round the bends. `from` is the point where they stand upright.
function route(points, from) {
  const P = [], mark = [], at = (i) => points[Math.max(0, Math.min(points.length - 1, i))];
  for (let i = 0; i < points.length - 1; i++) {                    // centripetal Catmull–Rom
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], gap = (p, q) => Math.sqrt(V.len(V.sub(q, p))) || 1e-3;
    const t1 = gap(a, b), t2 = t1 + gap(b, c), t3 = t2 + gap(c, d), on = (p, q, u, v, t) => V.mix(p, q, (t - u) / (v - u));
    mark.push(P.length);
    for (let j = 0; j < 20; j++) {
      const t = mix(t1, t2, j / 20), m = on(b, c, t1, t2, t);
      P.push(on(on(on(a, b, 0, t1, t), m, 0, t2, t), on(m, on(c, d, t2, t3, t), t1, t3, t), t1, t2, t));
    }
  }
  mark.push(P.length); P.push(at(points.length - 1));
  const n = P.length, T = P.map((_, i) => V.norm(V.sub(P[Math.min(i + 1, n - 1)], P[Math.max(i - 1, 0)]))), D = [0], W = [];
  for (let i = 1; i < n; i++) D.push(D[i - 1] + V.len(V.sub(P[i], P[i - 1])));
  const carry = (w, d) => V.norm(V.mad(w, d, -V.dot(w, d))), k = mark[from];
  W[k] = carry([0, 0, 1], T[k]);
  for (let i = k + 1; i < n; i++) W[i] = carry(W[i - 1], T[i]);
  for (let i = k - 1; i >= 0; i--) W[i] = carry(W[i + 1], T[i]);
  const len = D[n - 1];
  const find = (x) => { let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (D[m] <= x) a = m; else b = m; } return [a, clamp((x - D[a]) / (D[b] - D[a]))]; };
  const line = (x) => { if (x < 0) return V.mad(P[0], T[0], x); if (x > len) return V.mad(P[n - 1], T[n - 1], x - len); const [i, f] = find(x); return V.mix(P[i], P[i + 1], f); };
  const wing = (x) => { const [i, f] = find(clamp(x, 0, len)); return V.mix(W[i], W[i + 1], f); };
  const way = {
    len, line, wing, mark: mark.map((i) => D[i]),
    // where the spear is with its middle `x` along the line; `size` is its length there
    ride(x, roll = 0, size = way.size(x)) {
      const tip = line(x + size / 2), tail = line(x - size / 2), d = V.norm(V.sub(tip, tail)), w = carry(wing(x), d);
      return { c: V.mix(tip, tail, 0.5), q: aim(d, V.add(V.mul(w, Math.cos(roll)), V.mul(V.cross(d, w), Math.sin(roll)))), len: size };
    },
    // It cuts the corners, so an even speed along the line isn't an even speed for the spear. These two
    // turn a place on the line into the distance the spear itself has flown, and back.
    fit(size) {
      const N = 400, step = len / N;
      way.size = size;
      G = [0];
      for (let i = 1, was = way.ride(0).c; i <= N; i++) { const c = way.ride(i * step).c; G.push(G[i - 1] + V.len(V.sub(c, was))); was = c; }
      way.flown = (x) => { const k = clamp(x / step, 0, N - 1e-6), i = Math.floor(k); return mix(G[i], G[i + 1], k - i); };
      way.place = (g) => { let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; if (G[m] <= g) a = m; else b = m; } return (a + clamp((g - G[a]) / (G[b] - G[a] || 1))) * step; };
      return way;
    },
    // how far it has to roll at `x` to lie flat to the street
    flat(x) { const d = T[find(x)[0]], w = wing(x), to = V.cross([0, 1, 0], d); return Math.atan2(V.dot(V.cross(d, w), to), V.dot(w, to)); },
  };
  let G;
  return way;
}

export function createJourney(world) {
  let A = null;                     // everything that depends on the shape of the screen
  let raw = null, pen = null;

  const S = {
    cam: { eye: [0, 0, 0], look: [0, 1, 0], roll: 0, fov: 1, shift: 0 }, spear: { show: 1, glow: 0, amb: 1, rise: -9, band: 0, len: SPEAR, m: M.id(), a: [0, 0, 0], b: [1, 0, 0], light: [0, 0, 0] },
    wave: [-200, 0, -10], front: -200, door: 0, photo: {}, picture: 0, names: 0, namesM: M.id(), nameWidth: 0.05, nameGain: 1, nameLight: [0, 0, 0, 0],
    moon: [1.7, 1.8, 2.1], lamp: [1.12, 1.0, 0.92], moonIn: [0.9, 0.95, 1.1], lampIn: [1.55, 1.38, 1.22], bulbs: 1, bulbsIn: 1,
    fog: [0.0068, 0.0078, 0.0125, 0.0105], fogIn: [0.010, 0.007, 0.005, 0.010], wet: 1, cityGlow: 0.6,
    moonDir: [0, 1, 0], archDir: [1, 0, 0], arch: 0, mirror: 0, exposure: 1.5, bloom: 0.034, blur: 0, speed: 0, pan: [0, 0],
    sweep: [1.45 * FILL - 0.08, 0.26],                     // a picture's light keeps up with the tip along the bottom, and leans back towards the top
    vignette: 0.55, fade: 1, sat: 1.10, inside: 0, sky: true, town: true, showExt: true, showHall: false, wakes: [], flares: [], frames: [], time: 0,
  };

  // How far to slide the picture so `z0` (at a plane `h` metres tall in view) sits `f` of the way up the screen.
  const shiftFor = (z0, f, h, eyeZ) => -(z0 - f * h + h / 2 - eyeZ) / (h / 2);

  function layout(asp) {
    const tall = clamp((1.05 - asp) / 0.55);                    // 0 desktop … 1 phone
    const vf = mix(46, 66, tall) * Math.PI / 180, tv = Math.tan(vf / 2), th = tv * asp;

    // past the windows: a phone sees one picture at a time, a desktop two or three; closer in than the street lamps
    const track = 3.2, runW = Math.max(2.75, mix(3.6, 4.9, tall) * asp), run = runW / 2 / asp / track, trackFov = 2 * Math.atan(run) / vf - 1;
    const ph = Math.max(7.4 / asp, mix(15.2, 17.4, tall)), poster = ph / 2 / tv, pz = 1.6;
    const low = mix(0.315, 0.215, tall), pshift = shiftFor(0.14, low, ph, pz);
    const moon = [mix(0.66, 0.70, tall) * th, 1, (0.14 + ph * (1 - low - mix(0.15, 0.056, tall)) - pz) / poster];     // out of the way of the words
    const hh = Math.max(7.25, 3.5 / asp), hero = hh / 2 / tv, hz = 1.62;
    const hshift = shiftFor(0.19, mix(0.275, 0.262, tall), hh, hz);
    const last = { y: -14, z: 6.2 };
    last.shift = shiftFor(9.95, mix(0.42, 0.37, tall), 2 * 14 * tv, last.z);
    const introW = mix(0.40, 0.74, tall), introD = SPEAR / 2 / th / introW;      // side-on spear, same width as the loading mark
    A = { asp, tall, vf, tv, th, track, trackFov, runW, poster, pz, pshift, hero, hz, hshift, last, introD, introW, moon, heroY: WALL - hero };

    // ── camera, outside ──
    const w0 = WIN_S[0], w5 = PASS, beside = (t) => [t, WIN_X[0] + PACE * (t - w0), PACE];      // keeps exactly level with the spear, all the way past the pictures
    A.ox = curve([[0, START_X, 0], [0.85, START_X + 0.4, 0.6], [1.5, -60.5], [2.4, -45.5], [3.3, -29], beside(3.95), beside(w5 + 0.15), [w5 + 0.9, mix(-1.2, -0.95, tall)], [LOCK - 0.4, 0, 0]]);
    A.oy = curve([[0, LANE, 0], [2.3, LANE, 0], [3.5, -6.6], [w0 - 0.3, -track, 0], [w5 + 0.15, -track, 0], [w5 + 1.1, mix(-track, -poster, 0.60)], [LOCK - 0.3, -poster + 0.25], [LOCK + 0.6, -poster, 0]]);
    A.oz = curve([[0, 1.5, 0], [0.9, 1.42], [1.7, 0.95, 0], [2.9, 1.25], [w0 - 0.4, 1.75, 0], [w5 + 0.15, 1.75, 0], [LOCK - 0.7, 2.2, 0], [LOCK + 0.5, pz, 0]]);
    const turn = (wide, narrow) => mix(wide, narrow, tall);                                  // a phone sees less to the side, so it turns with the spear sooner
    A.oyaw = curve([[0, 0, 0], [1.8, 0, 0], [2.2, turn(0.01, 0.11)], [2.6, turn(0.04, 0.24)], [3.0, turn(0.17, 0.43)], [3.4, turn(0.44, 0.74)], [3.8, turn(0.98, 1.19)], [4.2, 1.50], [w0, Math.PI / 2, 0], [OUT_END, Math.PI / 2, 0]]);
    A.opit = curve([[0, 0, 0], [1.0, 0.03], [2.4, mix(0.05, 0.13, tall), 0], [4.2, 0, 0], [OUT_END, 0, 0]]);
    A.oroll = curve([[0, 0, 0], [2.7, 0, 0], [3.5, -0.085, 0], [4.4, 0, 0], [w5 + 0.3, 0, 0], [w5 + 1.05, 0.03, 0], [LOCK - 0.05, 0, 0]]);
    A.ofov = curve([[0, 0, 0], [0.9, 0], [1.9, 0.22, 0], [3.0, 0.17], [w0 - 0.3, trackFov, 0], [w5 + 0.15, trackFov, 0], [LOCK - 0.6, 0, 0]]);
    // looks up with the spear so the whole whirl is in the picture, and drops back with it as it lands
    const up = pshift - Math.max(0, (HOVER[2] + HUNG / 2 + 0.2 - pz) / (poster + HOVER[1]) / tv + pshift - 0.94);
    A.oshift = curve([[0, 0, 0], [w5 + 0.15, 0, 0], [LOOSE, up], [LOCK - 0.16, up, 0], [LOCK + 0.22, pshift, 0]]);

    // ── camera, inside ──
    A.iy = curve([[0, -poster, 0], [1.4, -poster + 0.2, 0.9], [1.95, -poster + 2.4], [2.4, mix(-poster, 0, 0.60)], [2.8, -0.8], [3.4, 7.4], [4.3, 14.2], [5.5, A.heroY - 1.8], [7.3, A.heroY, 0]]);
    A.iz = curve([[0, pz, 0], [1.7, pz], [2.65, 1.62, 0], [3.45, 1.80, 0], [5.2, hz, 0], [8.0, hz, 0]]);
    A.ishift = curve([[0, pshift, 0], [0.85, pshift - mix(0.36, 0.08, tall), 0], [2.4, -0.02], [3.15, 0, 0], [5.4, hshift * 0.8], [7.3, hshift, 0]]);
    A.ifov = curve([[0, 0, 0], [0.85, mix(-0.28, -0.15, tall), 0], [2.45, 0.16, 0], [3.35, 0.13], [4.8, 0, 0], [8.0, 0, 0]]);

    // ── their names: one line of light under the picture ──
    const nd = hero - 1.2;
    A.name = { w: Math.min(2 * nd * th * 0.88, 3.7), y: WALL - 1.2, d: nd };
    const onScreen = (z) => hz + (z - hz) * nd / hero;            // height out here that lines up with `z` on the wall
    A.line = onScreen(0.93);                                    // just above the candles
    A.hang = [0, A.name.y, onScreen(4.99)];                     // just above the frame
    A.hangLen = Math.min(3.0, 1.8 * nd * th);
    layRoutes(track * run * asp * (1 - 0.75 / track));
    if (raw) writeNames();
  }

  // ── lettering → a 3D pen path ──
  function setNames(d) { raw = d; if (A) writeNames(); }
  function writeNames() {
    const { piper, amp, donovan } = raw, n = A.name, w = (g) => g.x1 - g.x0, gap = 0.13;
    const place = [[piper, 0, 1], [amp, w(piper) + gap * 1.1, 0.92], [donovan, w(piper) + w(amp) * 0.92 + gap * 2.2, 1]];
    const W = place[2][1] + w(donovan), k = n.w / W, strokes = [];
    let at = 0;
    for (const [g, ox, sc] of place) {
      for (const st of g.strokes) {
        const pts = [], s = [];
        for (let i = 0; i < st.length; i += 2) {
          const p = [((st[i] - g.x0) * sc + ox - W / 2) * k, 0, st[i + 1] * sc * k];
          p[1] = 0.05 * Math.sin(p[0] * 2.1 + p[2] * 3.0);        // a little depth, so it turns with the camera
          if (pts.length) at += V.len(V.sub(p, pts[pts.length - 1]));
          pts.push(p); s.push(at);
        }
        // where the pen doubles back, start a fresh ribbon so it never folds over itself
        for (let i = 1, from = 0; i < pts.length; i++) {
          const turn = i < pts.length - 1 ? V.dot(V.norm(V.sub(pts[i], pts[i - 1])), V.norm(V.sub(pts[i + 1], pts[i]))) : -1;
          if (turn < 0.35) { strokes.push({ pts: pts.slice(from, i + 1), s: s.slice(from, i + 1) }); from = i; }
        }
        at += 0.10;                                              // pen lifts
      }
    }
    pen = { strokes, total: at - 0.10, k, o: [0, n.y, A.line] };
    S.namesM = M.basis([1, 0, 0], [0, 1, 0], [0, 0, 1], pen.o);
    S.nameWidth = 0.068 * k;
    world.setNames(strokes);
  }
  function nibAt(d) {
    const T = pen.strokes;
    let i = 0;
    while (i < T.length - 1 && d > T[i + 1].s[0]) i++;
    const { pts, s } = T[i], e = s.length - 1;
    let p, down = true;
    if (d >= s[e]) {
      const nx = T[i + 1];
      p = nx ? V.mix(pts[e], nx.pts[0], smooth((d - s[e]) / (nx.s[0] - s[e] || 1))) : pts[e];
      down = false;
    } else {
      let a = 0, b = e;
      while (b - a > 1) { const m = (a + b) >> 1; if (s[m] <= d) a = m; else b = m; }
      p = V.mix(pts[a], pts[b], (d - s[a]) / (s[b] - s[a] || 1));
    }
    return { p: V.add(p, pen.o), down };
  }
  const written = (u) => { const p = seg(u, ...WRITE); return ease.inOut(p) * 0.35 + p * 0.65; };

  // ── where the spear flies ── `half` is half the picture's width out where it glides
  function layRoutes(half) {
    // outside: down the street, straight past the windows with a slight float (lowest under each sill), then up the front of the building
    const step = 0.825, swell = Array.from({ length: 25 }, (_, i) => { const a = (i - 3) * Math.PI / 2, k = Math.min(1, (i + 1) / 3) * Math.cos(a); return [WIN_X[0] + (i - 3) * step, -0.72 + 0.03 * k, 0.85 - 0.06 * k]; });
    const out = route([[START_X + A.introD - 1.5, LANE, 1.22], [-56.5, LANE + 0.25, 1.72], [-47, -8.5, 2.5], [-38, -6.9, 2.4], [-31.5, -4.4, 2.1], [-27, -2.1, 1.45],
      ...swell, [-1.85, -1.25, 1.95], [-0.8, -1.95, 3.4], [0.1, -2.4, 5.0], [0.62, -2.6, 6.6], [0.75, -2.6, 8.2], [0.75, -2.6, 9.8]], 9);
    const size = Math.min(3.0, 1.62 * half), nose = Math.max(0.44 * half, size - 0.91 * half), top = out.mark[34] - 0.9;       // whole spear in the picture, tip well right of the middle
    const place = (x) => { const i = clamp((x - swell[0][0]) / step, 0, 25.9), j = Math.floor(i); return mix(out.mark[6 + j], out.mark[7 + j], i - j); };
    const x = (s) => place(WIN_X[0] + PACE * (s - WIN_S[0]) + nose - size / 2);
    out.fit(curve([[0, SPEAR, 0], [out.mark[5], SPEAR, 0], [x(4.3), size, 0], [x(PASS + 0.3), size, 0], [top, HUNG, 0]]));
    const a = out.flown(x(3.95)), b = out.flown(x(PASS + 0.15)), pace = (b - a) / (PASS + 0.15 - 3.95), flight = curve([
      [0.95, 0, 2], [1.25, (a - 10.4) * 0.20], [1.65, (a - 10.4) * 0.63], [2.15, a - 10.4], [2.6, a - 6.1], [3.2, a - 2.75], [3.95, a, pace], [PASS + 0.15, b, pace], [LOOSE, out.flown(top), 6]]);
    A.out = out;
    A.along = (s) => out.place(flight(s));
    // rolls as it comes down the street, then holds itself broadside past the pictures, only just rocking
    const broad = 3 * Math.PI, rock = 0.14, full = 2 * Math.PI;
    A.roll = curve([[0.95, 0.9, 7.5], [2.6, broad - 0.7], [WIN_S[0] - 0.8, broad, 0], ...WIN_S.map((t, i) => [t, broad + (i % 2 ? rock : -rock), 0]), [LOOSE, broad + (((out.flat(top) - broad) % full) + full) % full, 0]]);
    // when the tip, as the camera sees it, reaches the edge of each picture
    A.kindle = WIN_X.map((w, i) => { for (let s = WIN_S[i] - 1.2; ; s += 0.01) { const o = out.ride(A.along(s)), tip = V.mad(o.c, Q.axes(o.q)[0], -o.len / 2), eye = A.ox(s); if (s > WIN_S[i] || eye + (tip[0] - eye) * A.track / (A.track + tip[1]) > w - 0.62) return s; } });

    // over the sign it lets go of the line: whirls round, draws back, and slams into its brackets
    const from = out.ride(top, A.roll(LOOSE)), way = V.mul(V.sub(from.c, out.ride(A.along(LOOSE - 0.01)).c), 100), d = V.mul(Q.axes(from.q)[0], -1), back = LOCK - 0.17;
    A.whirl = {
      x: curve([[LOOSE, from.c[0], way[0]], [back, HOVER[0], 0], [LOCK, SIGN[0], 0]]), y: curve([[LOOSE, from.c[1], way[1]], [back, HOVER[1], -0.5], [LOCK, SIGN[1], 30]]), z: curve([[LOOSE, from.c[2], way[2]], [back, HOVER[2], 0], [LOCK, SIGN[2], -4]]),
      turn: curve([[LOOSE, Math.atan2(d[2], d[0]), 1.5], [back, 3 * Math.PI + 0.2, 0], [LOCK, 3 * Math.PI, -2.4]]), lean: d[1] / Math.hypot(d[0], d[2]),
    };

    // inside: off the wall, down in one sweep, level through the doors, and a slow weave up the room
    const into = route([[2.6, -0.25, 8.42], [0, -0.25, 8.42], [-1.45, -0.40, 8.44], [-2.35, -1.05, 7.75], [-2.3, -2.2, 6.25], [-1.6, -3.3, 4.45], [-0.75, -3.8, 2.95], [-0.16, -2.9, 2.0], [0, -1.1, 1.66], [0.05, 3, 1.72], [0.5, 9.5, 2.1], [-0.45, 17, 2.3], [0, 23, 2.25], [0, 25.2, 2.2]], 1);
    const off = into.mark[1], sill = into.mark[8];
    into.fit(curve([[off, HUNG, 0], [off + 6, SPEAR, 0]]));
    // gathers speed evenly all the way down and up the room, and stops at the picture
    const t0 = WAKE - 0.06, t2 = 3.8, f0 = into.flown(off), f1 = into.flown(sill), f2 = into.flown(into.len), v = 2 * (f1 - f0) / (SILL - t0), v2 = 2 * (f2 - 3.4 - f1) / (t2 - SILL) - v;
    const fall = curve([[t0, f0, 0], [mix(t0, SILL, 0.5), mix(f0, f1, 0.25), v / 2], [SILL, f1, v], [t2, f2 - 3.4, v2], [t2 + 0.45, f2, 0]]);
    A.into = into;
    A.down = (u) => into.place(fall(u));
  }

  // ── the spear, outside ──
  const LAMP = [1.12, 1.0, 0.92], power = (k) => { S.lamp = LAMP.map((v) => v * k); S.bulbs = k; };
  const street = curve([[0.95, START_X + 4, 8], [1.25, -50], [1.55, -24], [1.95, 25], [2.35, 90], [2.7, 130, 0]]);      // street lamps catch in a line and run on to the Arch
  function spearOut(s) {
    if (s < 0.95) {                                               // turns from the loading pose to point down the street
      const t = ease.inOut(seg(s, 0.18, 0.80)), back = smooth(s, 0.55, 0.95);
      const a = mix(Math.PI / 2, 0, t), roll = -t * 0.9;
      return {
        c: [START_X + A.introD - back * 1.5, LANE, mix(1.5, 1.22, t) - 0.02 * Math.sin(s * 3)], len: SPEAR, glow: 0.12 + 0.75 * back,
        q: aim([Math.cos(a), Math.sin(a), 0.05 * t], V.norm([-Math.sin(a) * Math.sin(roll), Math.cos(a) * Math.sin(roll), Math.cos(roll)])),
      };
    }
    if (s < LOOSE) {
      const o = A.out.ride(A.along(s), A.roll(s));
      o.glow = 1 + 0.8 * A.kindle.reduce((g, k) => g + (s > k ? Math.exp(-(s - k) * 4) * smooth(s, k, k + 0.10) : 0), 0);     // flares as it lights each picture
      return o;
    }
    const k = s - LOCK;
    if (k < 0) {
      const { x, y, z, turn, lean } = A.whirl, a = turn(s), d = [Math.cos(a), lean * (1 - smooth(s, LOOSE, LOOSE + 0.3)), Math.sin(a)];
      return { c: [x(s), y(s), z(s)], q: aim(d, V.cross([0, 1, 0], d)), len: HUNG, glow: 1 + 0.5 * smooth(s, LOOSE, LOCK) };
    }
    const ring = Math.exp(-k * 7) * Math.sin(k * 78);                       // and it hums like a tuning fork
    return { c: [SIGN[0], SIGN[1], SIGN[2] + 0.03 * ring], q: Q.swing(LEFT, 0.022 * ring), len: HUNG, glow: 0.15 + 2.3 * Math.exp(-k * 3.2) };
  }

  // ── the spear, inside ──
  const HOLD = V.norm([-0.62, 0.42, -0.66]), PEN = aim(HOLD, [0.6, 0.2, -0.45]);        // like a pen in a right hand
  function spearIn(u, t) {
    if (u < WRITE[0]) {
      const spin = Math.max(0, u - SILL + 0.3), gone = u - WAKE, off = smooth(gone, -0.40, 0) * (1 - smooth(gone, 0.05, 0.7)), pen = smooth(u, WRITE[0] - 0.45, WRITE[0]);
      const o = A.into.ride(A.down(u), 2 * Math.PI * smooth(gone, -0.30, 0.65) + 1.7 * spin * spin / (spin + 0.4)), p = seg(u, 0, WAKE);
      if (gone < 0.7) {                                                                  // comes alive: rattles harder and harder, wrenches itself off the wall, dips its head
        const shake = (0.004 + 0.050 * p * p * p) * (1 - smooth(gone, 0, 0.25));
        o.c = V.add(o.c, [0.10 * off, -0.75 * off, 0.24 * off + 0.7 * shake * Math.sin(t * 71)]);
        o.q = Q.swing(o.q, -0.16 * off + shake * Math.sin(t * 88));
      }
      o.glow = gone < 0 ? mix(0.15, 1.6, p * p) : 1.1 + 1.4 * Math.exp(-gone * 4);
      if (pen > 0) { const w = writer(u); o.c = V.mix(o.c, w.c, pen); o.q = Q.slerp(o.q, w.q, pen); o.len = mix(o.len, w.len, pen); }
      return o;
    }
    return writer(u);
  }
  // writes, then hangs itself above the picture the way it does outside
  function writer(u) {
    const len = A.name.w * 0.44, n = nibAt(written(u) * pen.total), up = smooth(u, WRITE[1] + 0.05, WRITE[1] + 1.0);
    const c = V.mix(V.mad(n.p, HOLD, -len / 2), A.hang, up);
    c[1] -= Math.sin(up * Math.PI) * 0.5;
    return { c, q: Q.slerp(PEN, LEFT, up), len: mix(len, A.hangLen, up), glow: mix(1.0, 0.2, up), nib: n.p, writing: n.down && u > WRITE[0] && u < WRITE[1] };
  }

  function placeSpear(o, light = 1) {
    const [x, y, z] = Q.axes(o.q), sp = S.spear, g = o.glow * light;
    sp.m = M.basis(x, y, z, o.c); sp.len = o.len; sp.glow = o.glow;
    sp.a = V.mad(o.c, x, -o.len / 2); sp.b = V.mad(o.c, x, o.len / 2);
    sp.light = [2.6 * g, 1.18 * g, 0.36 * g];
    sp.amb = 0.8 + o.glow * 0.25;
  }
  // what it leaves in the air: a haze of light around and behind it, and three wisps winding round the shaft
  const along = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
  const WISPS = [[3.6, 2.4, 0, 1], [-2.7, -1.7, 2.1, 0.8], [5.2, 3.3, 4.2, 0.62]], BITS = 48, thin = along(BITS, (f) => smooth(f, 0, 0.12) * (1 - f));      // each: twist, spin, start, how wide
  function trail(way, x, o, speed, t, wound = 1, gain = 1) {
    const size = o.len, off = V.sub(o.c, way.ride(x, 0, size).c), k = clamp(speed / PACE) * gain, back = Math.min(5, 0.8 + speed * 0.22);
    if (k < 0.02) return;
    const clear = (p) => smooth(V.len(V.sub(p, S.cam.eye)), 0.5, 2.3);                        // gone before it crosses the lens
    const haze = along(40, (f) => V.mad(way.line(x + size * 0.40 - (size * 0.9 + back) * f), off, 1 - f));
    S.wakes.push({ pts: haze, s: haze.map((p, i) => smooth(i / 39, 0, 0.16) * (1 - i / 39) * clear(p)), width: 0.12 * size / (1 + speed * 0.05), gain: 0.55 * k, core: 0 });
    if (wound <= 0) return;
    const len = size * 0.95 + back * 0.9, slack = 1 / Math.max(1, speed * 0.16), rail = along(BITS, (f) => {
      const at = x + size * 0.43 - len * f, p = way.line(at), w = way.wing(at);
      return [V.mad(p, off, 1 - f), w, V.cross(V.norm(V.sub(way.line(at + 0.05), p)), w)];
    });
    for (const [twist, spin, phase, wide] of WISPS) {
      const pts = rail.map(([c, w, b], i) => {
        const f = i / (BITS - 1), a = f * len * twist * slack - t * spin + phase, r = wide * size ** 0.7 * (0.012 + 0.10 * smooth(f, 0, 0.32) + 0.05 * f) * (1 + 0.3 * Math.sin(f * 9 - t * 3 + phase));
        return V.mad(V.mad(c, w, r * Math.cos(a)), b, r * Math.sin(a));
      });
      S.wakes.push({ pts, s: thin, width: 0.043 * Math.sqrt(size), gain: k * wound, core: 1, seed: phase });
    }
  }
  // the arcs that both ends draw as it whirls
  function sweep(fly, now, span, gain) {
    const n = 30, was = along(n, (f) => fly(now - span * f)).map((o) => [o.c, V.mul(Q.axes(o.q)[0], o.len * 0.47)]);
    for (const side of [-1, 1]) {
      const pts = was.map(([c, d]) => V.mad(c, d, side));
      S.wakes.push({ pts, s: pts.map((_, i) => 1 - i / (n - 1)), width: side < 0 ? 0.34 : 0.22, gain: gain * (side < 0 ? 1 : 0.7), core: 0.5 });
    }
  }
  function shock(p, r, gain, k) { if (k > 0 && k < 1) S.flares.push({ p, r, gain: gain * (1 - k) ** 1.6, turn: 0, ray: 0, ring: 0.02 + 0.98 * ease.out(k) }); }
  function glint(p, r, gain, turn = 0, ray = 1.1) { if (gain > 0.01) S.flares.push({ p, r, gain, turn, ray }); }

  const vel = (f, t) => (f(t + 0.02) - f(t - 0.02)) / 0.04;
  const creep = (k) => 1 - (1 - k) ** 2;                          // the camera never quite stops at the doors: `near` 0 … 1 is how far it has crept up

  // look = [x, y] from the pointer or a tilting phone: slide sideways, keep the subject put
  function lens(eye, yaw, pitch, roll, fov, shift, look, hold, give, speed) {
    const f = [Math.cos(yaw) * Math.cos(pitch), Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch)], r = [Math.sin(yaw), -Math.cos(yaw), 0], c = S.cam;
    c.eye = V.add(eye, V.add(V.mul(r, look[0] * give), [0, 0, look[1] * give * 0.45]));
    c.look = V.mad(eye, f, hold); c.roll = roll; c.fov = A.vf * (1 + fov); c.shift = shift;
    S.speed = clamp(speed / 20, 0, 1) ** 1.4 * 0.075;
  }

  const lap = curve([[-0.1, 0, PACE], [-0.1 + 1.8 / PACE, 1.8, PACE * 1.6], [CATCH - 0.05, FRAME]]);      // the light round a window keeps to the tip along the sill, then races up to meet itself

  // ── outside ──
  // `stir`: how much the typing has woken it, `since`: seconds since the last letter
  function outside(s, look, t, rate = 1, stir = 0, since = 9, near = 0) {
    s = clamp(s, 0, OUT_END);
    S.time = t; S.wakes = []; S.flares = []; S.frames = [];
    const eye = [A.ox(s), A.oy(s), A.oz(s)], yaw = A.oyaw(s);
    const tracking = smooth(s, 3.7, WIN_S[0] - 0.3) * (1 - smooth(s, WIN_S[5] + 0.25, WIN_S[5] + 1.2)), end = smooth(s, LOCK - 1, LOCK + 0.5);
    const k = s - LOCK, hit = k > 0 ? Math.exp(-k * 5.5) : 0;                                          // the whole street jumps when it lands
    const calm = 0.006 + 0.012 * smooth(s, 1.2, 2.2) * (1 - smooth(s, 3, 4)), sh = (a, b) => Math.sin(t * a) * Math.sin(t * b);
    eye[1] += sh(1.3, 0.7) * calm; eye[2] += sh(1.7, 0.9) * calm + hit * 0.08 * Math.sin(k * 70);
    const fwd = vel(A.ox, s) * Math.cos(yaw) + vel(A.oy, s) * Math.sin(yaw);
    lens(eye, yaw, A.opit(s) + hit * 0.007 * Math.sin(k * 58), A.oroll(s) + hit * 0.008 * Math.sin(k * 49), A.ofov(s) - 0.045 * creep(near), A.oshift(s) - 0.03 * creep(near),
      look, mix(mix(14, A.track + 0.4, tracking), A.poster, end), mix(0.35, 0.16, tracking) + 0.4 * end, Math.max(0, fwd * rate));
    const slide = vel(A.ox, s) * rate;
    S.pan = [clamp(Math.sign(slide) * Math.max(0, Math.abs(slide) - 1.6 * PACE) * tracking * 0.011 / A.runW, -0.14, 0.14), 0];      // blurs when it's rushed, not at its own pace

    const o = spearOut(s), rest = smooth(k, 0.55, 1);
    if (rest > 0) {                                                                          // asleep, just: it breathes, and a glint runs along it now and then
      o.glow += rest * (0.05 + 0.05 * Math.sin(t * 1.6)) + 0.9 * stir;
      o.c[2] += 0.02 * stir * Math.sin(t * 71); o.q = Q.swing(o.q, 0.022 * stir * Math.sin(t * 83));
    }
    const run = since < 0.45 ? since / 0.4 : rest > 0 ? (t % 4.5) / 0.9 : 9;
    S.spear.rise = 1.03 - 1.1 * run; S.spear.band = since < 0.45 ? 1.6 : 0.5;
    placeSpear(o, s < 0.95 ? 0.5 : mix(1, 0.62, smooth(s, 2.6, 3.8) * (1 - smooth(s, PASS + 0.2, PASS + 1))));                              // so close to the wall it would drown itself out
    if (s > 0.95 && s < LOOSE + 0.1) trail(A.out, A.along(s), o, vel(A.along, s), t, smooth(s, 2.4, 3.2), 1 - smooth(s, LOOSE - 0.15, LOOSE + 0.1));
    if (s > LOOSE - 0.15 && k < 0.22) sweep(spearOut, s, 0.30, smooth(s, LOOSE - 0.15, LOOSE + 0.1) * (1 - smooth(k, 0, 0.22)));
    const lit = o.glow - 1;
    if (s > 0.95 && k < 0) glint(S.spear.a, o.len * 0.30, 0.55 * smooth(s, 0.95, 1.6) + 1.1 * Math.max(0, lit), t * 0.5);
    if (hit > 0.01) {
      for (const x of [-1.35, 0, 1.35]) glint([x, -0.6, SIGN[2]], x ? 2.4 : 5, (x ? 1.5 : 1.0) * Math.exp(-k * 11), 0, x ? 0.8 : 0);
      shock([0, -0.35, SIGN[2]], 15, 1.1, k / 0.6);                                          // the blow goes out across the bricks
    }
    A.kindle.forEach((at, i) => { if (s > at - 0.1 && s < at + 1.3) S.frames.push({ x: WIN_X[i], head: lap(s - at), gain: 1 - smooth(s, at + CATCH * 0.8, at + CATCH + 0.25), stay: 1 - smooth(s, at + CATCH, at + 1.3) }); });

    power(1);
    S.wave[0] = s < 0.95 ? -200 : s < PASS ? Math.min(S.spear.a[0] + mix(0.5, -0.5 * o.len - 0.4, smooth(s, 2.6, 3.8)), -2.35) : -2.35;       // SqWires' own lamps come on with it, as far as the doors
    S.front = s < 0.95 ? -200 : street(s);
    S.wave[1] = k > 0 ? k * 36 : 0;
    S.wave[2] = -10;
    PHOTOS.forEach((n, i) => { S.photo[n] = seg(s, A.kindle[i], A.kindle[i] + CATCH); });
    S.picture = 0; S.names = 0; S.nameLight = [0, 0, 0, 0];
    S.door = 0; S.inside = 0; S.showExt = true; S.showHall = false; S.sky = true;
    S.town = s < 5.4;
    S.mirror = mix(0, 0.14, smooth(s, 3.9, 4.5) * (1 - smooth(s, WIN_S[5] + 0.35, WIN_S[5] + 0.95)));
    S.arch = s < 5 ? mix(0.30, 0.235, A.tall) : 0; S.archDir = [1, 0, 0];
    S.moonDir = V.norm(s < 7 ? [1, mix(-0.30, -0.105, A.tall), mix(0.30, 0.50, A.tall)] : A.moon);
    S.cityGlow = 0.55;
    S.exposure = mix(1.55, 1.45, tracking) * (1 + 0.6 * hit);
    S.vignette = mix(0.62, 0.5, tracking);
    S.bloom = 0.036; S.blur = 0;
    return S;
  }

  // ── inside ── u: seconds since the password, q: page scroll (0 names, 1 form, 2 the last view)
  function inside(u, q, look, t, near = 0) {
    S.time = t; S.wakes = []; S.flares = []; S.frames = [];
    const w = clamp(u, 0, IN_END);
    const crept = creep(near) * (1 - smooth(u, 0, 0.85));
    let y = A.iy(w), z = A.iz(w), shift = A.ishift(w) - 0.03 * crept, blur = 0, dim = 1;
    const form = smooth(q, 0.10, 0.95), out = smooth(q, 1.08, 1.96), rise = smooth(out, 0.62, 1);
    if (q > 0) {
      y = mix(mix(y, 12.4, form), A.last.y, ease.inOut(out) * 0.6 + out * 0.4);
      z = mix(mix(z, 1.72, form), A.last.z, rise);
      shift = mix(mix(shift, 0, form), A.last.shift, rise);
      blur = 0.92 * smooth(q, 0.35, 0.95) * (1 - smooth(q, 1.06, 1.35)); dim = mix(1, 0.5, blur);
    }
    const outdoors = y < -0.35;
    S.pan = [0, 0];
    lens([Math.sin(t * 1.1) * Math.sin(t * 0.63) * 0.006, y, z + Math.sin(t * 0.9) * 0.004], Math.PI / 2, 0, 0, q > 0 ? 0 : A.ifov(w) - 0.045 * crept, shift,
      look, outdoors ? 14 : Math.max(4, 25.6 - y), outdoors ? 0.5 : 0.30, q > 0 ? 0 : Math.max(0, vel(A.iy, w)));

    const home = q > 1.5;                                        // by the time we look up, it is back above the sign
    const o = home ? { c: SIGN, q: LEFT, len: HUNG, glow: 0.16 } : spearIn(u < IN_END ? u : 99, t);
    placeSpear(o, u < WRITE[0] ? 1.15 : 0.5);
    const lit = seg(u, 0, STIR), gone = u - WAKE, coil = smooth(u, STIR - 0.15, WAKE);
    S.spear.rise = 1.03 - 1.08 * lit * lit; S.spear.band = u < WAKE ? 2.6 * (1 - smooth(u, STIR, WAKE)) : 0;      // light runs down the shaft and out to the tip
    if (u < WRITE[0]) {
      if (coil > 0) trail(A.into, A.down(u), o, Math.max(PACE * coil, vel(A.down, u)), t * 2.2, 1 - smooth(u, SILL - 0.3, SILL + 0.1), coil);
      glint(S.spear.a, o.len * 0.30, (0.6 * smooth(u, STIR - 0.1, STIR + 0.1) + 1.5 * Math.exp(-(((u - STIR) / 0.13) ** 2)) + (gone > 0 ? 1.4 * Math.exp(-gone * 6) : 0)) * (1 - smooth(u, WRITE[0] - 0.5, WRITE[0])), t * 0.5);
      shock(V.add(SIGN, [0, -0.8, 0.2]), 8, 1.1, gone / 0.5);
    }
    if (u > SILL - 0.05) glint([0, -0.3, 1.7], 2.4, 1.1 * Math.exp(-(u - SILL + 0.05) * 8), 0.4, 0.6);
    S.nib = o.writing ? o.nib : null;

    // the building's lights sink while it gathers itself, and surge as it goes
    power(1 - 0.88 * smooth(u, 0.05, 0.6) * (1 - smooth(gone, -0.04, 0.10)) * (1 + 0.10 * Math.sin(t * 47) * Math.sin(t * 31)) + (gone > 0 ? 0.7 * Math.exp(-gone * 4) * smooth(gone, 0, 0.10) : 0));
    S.wave[0] = S.front = 200; S.wave[1] = 99;
    S.wave[2] = u > IN_END ? 60 : u < DOORS ? -4 : Math.max(-4, A.into.line(A.down(u))[1]) + 1.6 + Math.max(0, u - 3.7) * 14;
    PHOTOS.forEach((n) => { S.photo[n] = 1; });
    S.picture = seg(u, 3.6, 4.6);
    const p = seg(u, ...WRITE);
    S.names = u > WRITE[1] ? 1e3 : p > 0 ? written(u) * pen.total : 0;
    S.nameGain = 0.95;
    S.nameLight = [0, pen.o[1], pen.o[2], 0.8 * p];
    S.door = mix(ease.outBack(seg(u, DOORS, DOORS + 0.72)) * 1.72, 0, smooth(q, 1.60, 1.85));
    S.inside = seg(u, DOORS, DOORS + 0.3) * (1 - smooth(q, 1.6, 1.9));
    S.showExt = y < 2.4; S.town = false;
    S.showHall = S.door > 0.004 || !outdoors;
    S.sky = S.showExt;
    S.mirror = outdoors ? 0 : 0.19;
    const last = smooth(q, 1.3, 1.6);
    S.arch = last > 0 ? mix(0.54, 0.50, A.tall) : 0; S.archDir = [0, 1, 0];
    S.moonDir = V.norm(last > 0 ? [0, 1, mix(0.34, 0.30, A.tall)] : A.moon);
    S.exposure = mix(1.5, 1.42, smooth(y, -3, 4)) * dim;
    S.bloom = 0.036;
    S.blur = blur; S.vignette = 0.55; S.cityGlow = 0.55;
    return S;
  }

  return { S, layout, setNames, outside, inside, get A() { return A; } };
}
