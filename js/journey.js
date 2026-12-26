// The choreography. One take, in two halves:
//   outside(s)      down the street, past the windows, back to face the doors
//   inside(u, q)    through the doors and up the room; q then follows the page scroll
// Both are pure functions of their clock, so the shot can be paused, scrubbed or rewound.
import { V, M, clamp, mix, seg, smooth, ease, curve } from './gl.js';
import { PHOTOS } from './world.js';

const WIN_X = [-20.2, -16.9, -13.6, -10.3, -7.0, -3.7];
const BEAT = 1.6, PACE = 3.3 / BEAT;                // from one window to the next: seconds, metres a second
export const WIN_S = WIN_X.map((_, i) => 4.6 + i * BEAT);
export const LOCK = 15;                             // home above the sign
export const OUT_END = LOCK + 1;
export const DOORS = 1.42;                          // seconds after the password that they swing open
const SILL = 1.85;                                  // and that the spear goes through
export const WRITE = [4, 6.7];                      // seconds spent writing their names
export const FREE = 5.9;                            // the page can scroll
export const IN_END = 8;
const SIGN = [0, -0.25, 8.42], HUNG = 4.35;         // on its brackets, and how long it is there
const START_X = -66, LANE = -8.4;
const SPEAR = 3.2;
const WALL = 27;                                    // end of the hall
const PASS = WIN_S[5];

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
    // how far it has to roll at `x` for the wings to stand upright
    upright(x) { const d = T[find(x)[0]], w = wing(x), a = Math.atan2(V.dot(V.cross(d, w), [0, 0, 1]), w[2]); return a < 0 ? a + 2 * Math.PI : a; },
  };
  let G;
  return way;
}

export function createJourney(world) {
  let A = null;                     // everything that depends on the shape of the screen
  let raw = null, pen = null;

  const S = {
    cam: { eye: [0, 0, 0], look: [0, 1, 0], roll: 0, fov: 1, shift: 0 }, spear: { show: 1, glow: 0, amb: 1, len: SPEAR, m: M.id(), a: [0, 0, 0], b: [1, 0, 0], light: [0, 0, 0] },
    wave: [-200, 0, -10], front: -200, door: 0, photo: {}, picture: 0, names: 0, namesM: M.id(), nameWidth: 0.05, nameGain: 1, nameLight: [0, 0, 0, 0],
    moon: [1.7, 1.8, 2.1], lamp: [1.12, 1.0, 0.92], moonIn: [0.9, 0.95, 1.1], lampIn: [1.55, 1.38, 1.22], bulbs: 1, bulbsIn: 1,
    fog: [0.0068, 0.0078, 0.0125, 0.0105], fogIn: [0.010, 0.007, 0.005, 0.010], wet: 1, cityGlow: 0.6,
    moonDir: [0, 1, 0], archDir: [1, 0, 0], arch: 0, mirror: 0, exposure: 1.5, bloom: 0.034, blur: 0, speed: 0, pan: [0, 0],
    vignette: 0.55, fade: 1, sat: 1.10, inside: 0, sky: true, town: true, showExt: true, showHall: false, wakes: [], time: 0,
  };

  // How far to slide the picture so `z0` (at a plane `h` metres tall in view) sits `f` of the way up the screen.
  const shiftFor = (z0, f, h, eyeZ) => -(z0 - f * h + h / 2 - eyeZ) / (h / 2);

  function layout(asp) {
    const tall = clamp((1.05 - asp) / 0.55);                    // 0 desktop … 1 phone
    const vf = mix(46, 66, tall) * Math.PI / 180, tv = Math.tan(vf / 2), th = tv * asp;

    // past the windows: one picture fills a phone, two or three fit a desktop; closer in than the street lamps
    const track = 3.2, runW = Math.max(2.3, mix(3.6, 4.05, tall) * asp), run = runW / 2 / asp / track, trackFov = 2 * Math.atan(run) / vf - 1;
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
    const wx = WIN_S.map((t, i) => [t, WIN_X[i], PACE * 0.72]), w0 = WIN_S[0], w5 = PASS;      // lingers a little on each picture
    A.ox = curve([[0, START_X, 0], [0.85, START_X + 0.4, 0.6], [1.5, -60.5], [2.4, -45.5], [3.3, -30], [w0 - 0.8, -23.3], ...wx, [w5 + 0.55, -2.0], [w5 + 1.05, mix(-0.75, -0.1, tall)], [LOCK - 0.45, 0, 0]]);
    A.oy = curve([[0, LANE, 0], [2.3, LANE, 0], [3.5, -6.6], [w0 - 0.3, -track, 0], [w5 + 0.15, -track, 0], [w5 + 1.1, mix(-track, -poster, 0.60)], [LOCK - 0.3, -poster + 0.25], [LOCK + 0.6, -poster, 0]]);
    A.oz = curve([[0, 1.5, 0], [0.9, 1.42], [1.7, 0.95, 0], [2.9, 1.25], [w0 - 0.4, 1.75, 0], [w5 + 0.15, 1.75, 0], [LOCK - 0.7, 2.2, 0], [LOCK + 0.5, pz, 0]]);
    const turn = (wide, narrow) => mix(wide, narrow, tall);                                  // a phone sees less to the side, so it turns with the spear sooner
    A.oyaw = curve([[0, 0, 0], [1.8, 0, 0], [2.2, turn(0.01, 0.11)], [2.6, turn(0.04, 0.24)], [3.0, turn(0.17, 0.43)], [3.4, turn(0.44, 0.74)], [3.8, turn(0.98, 1.19)], [4.2, 1.50], [w0, Math.PI / 2, 0], [OUT_END, Math.PI / 2, 0]]);
    A.opit = curve([[0, 0, 0], [1.0, 0.03], [2.4, mix(0.05, 0.13, tall), 0], [4.2, 0, 0], [OUT_END, 0, 0]]);
    A.oroll = curve([[0, 0, 0], [2.7, 0, 0], [3.5, -0.085, 0], [4.4, 0, 0], [w5 + 0.3, 0, 0], [w5 + 1.05, 0.03, 0], [LOCK - 0.05, 0, 0]]);
    A.ofov = curve([[0, 0, 0], [0.9, 0], [1.9, 0.22, 0], [3.0, 0.17], [w0 - 0.3, trackFov, 0], [w5 + 0.15, trackFov, 0], [LOCK - 0.6, 0, 0]]);
    A.oshift = curve([[0, 0, 0], [w5 + 0.15, 0, 0], [LOCK - 0.3, pshift], [LOCK + 0.4, pshift, 0]]);

    // ── camera, inside ──
    A.iy = curve([[0, -poster, 0], [1.0, -poster + 0.2, 0.9], [1.55, -poster + 2.4], [2.0, mix(-poster, 0, 0.60)], [2.4, -0.8], [3.05, 7.4], [4.0, 14.2], [5.2, A.heroY - 1.8], [7.0, A.heroY, 0]]);
    A.iz = curve([[0, pz, 0], [1.4, pz], [2.35, 1.62, 0], [3.15, 1.80, 0], [4.9, hz, 0], [7.7, hz, 0]]);
    A.ishift = curve([[0, pshift, 0], [1.1, pshift, 0], [2.1, -0.02], [2.85, 0, 0], [5.1, hshift * 0.8], [7.0, hshift, 0]]);
    A.ifov = curve([[0, 0, 0], [1.25, 0], [2.15, 0.16, 0], [3.05, 0.13], [4.5, 0, 0], [7.7, 0, 0]]);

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
    // outside: down the street, past the windows on a slow swell, up and round, and into its brackets from the right
    const swell = Array.from({ length: 10 }, (_, i) => [-20.6 + i * 1.8, -0.75, 0.78 + 0.05 * Math.sin(i * Math.PI / 2)]);
    const out = route([[START_X + A.introD - 1.5, LANE, 1.22], [-56.5, LANE + 0.25, 1.72], [-47, -8.5, 2.5], [-38, -6.9, 2.4], [-31.5, -4.4, 2.1], [-27, -2.1, 1.45], [-23.6, -0.95, 0.9],
      ...swell, [-3.0, -1.05, 1.0], [-1.8, -1.75, 1.75], [-0.4, -2.35, 3.1], [0.95, -2.55, 4.7], [1.95, -2.3, 6.2], [2.3, -1.8, 7.4], [1.95, -1.2, 8.25], [1.0, -0.7, 8.55], [-0.2, -0.5, 8.58], [-2.8, -0.45, 8.58]], 7);
    const size = Math.min(3.0, 1.62 * half), nose = half * mix(0.44, 0.60, A.tall);       // whole spear in the picture, tip right of the middle
    const x = (s) => out.mark[7] + WIN_X[0] + PACE * (s - WIN_S[0]) + nose - size / 2 - swell[0][0], top = out.len - 2.8;
    out.fit(curve([[0, SPEAR, 0], [out.mark[5], SPEAR, 0], [x(4.3), size, 0], [x(PASS + 0.3), size, 0], [top - 1.5, HUNG, 0]]));
    const a = out.flown(x(3.9)), b = out.flown(x(PASS + 0.15)), h = out.flown(top) - b, flight = curve([
      [0.95, 0, 2], [1.25, (a - 9.5) * 0.20], [1.65, (a - 9.5) * 0.63], [2.15, a - 9.5], [2.6, a - 5.1], [3.2, a - 2.1], [3.9, a, PACE],
      [PASS + 0.15, b, PACE], [PASS + 0.75, b + h * 0.17], [PASS + 1.4, b + h * 0.62], [PASS + 1.9, b + h * 0.91], [LOCK - 0.02, b + h, 0]]);
    A.out = out;
    A.along = (s) => out.place(flight(s));
    const turns = 4 * Math.PI;
    A.roll = curve([[0.95, 0.9, 7.5], [2.6, 10.4], [3.9, turns, 0], [PASS + 0.4, turns, 0], [LOCK - 0.35, turns + out.upright(top), 0]]);
    A.kindle = WIN_S.map((s) => s - (0.72 + nose * A.track / (A.track - 0.75)) / PACE);     // when the tip reaches the edge of each picture

    // inside: off the brackets, down in one sweep, level through the doors, and a slow weave up the room
    const into = route([[2.6, -0.25, 8.42], [0, -0.25, 8.42], [-1.45, -0.40, 8.44], [-2.35, -1.05, 7.75], [-2.3, -2.2, 6.25], [-1.6, -3.3, 4.45], [-0.75, -3.8, 2.95], [-0.16, -2.9, 2.0], [0, -1.1, 1.66], [0.05, 3, 1.72], [0.5, 9.5, 2.1], [-0.45, 17, 2.3], [0, 23, 2.25], [0, 25.2, 2.2]], 1);
    const off = into.mark[1], sill = into.mark[8];
    into.fit(curve([[off, HUNG, 0], [off + 6, SPEAR, 0]]));
    // gathers speed evenly all the way down and up the room, and stops at the picture
    const t0 = 0.12, t2 = 3.5, f0 = into.flown(off), f1 = into.flown(sill), f2 = into.flown(into.len), v = 2 * (f1 - f0) / (SILL - t0), v2 = 2 * (f2 - 3.4 - f1) / (t2 - SILL) - v;
    const fall = curve([[t0, f0, 0], [mix(t0, SILL, 0.5), mix(f0, f1, 0.25), v / 2], [SILL, f1, v], [t2, f2 - 3.4, v2], [t2 + 0.45, f2, 0]]);
    A.into = into;
    A.down = (u) => into.place(fall(u));
  }

  // ── the spear, outside ──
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
    const gliding = smooth(s, 3.4, 4.4) * (1 - smooth(s, PASS, PASS + 0.8)), o = A.out.ride(A.along(s), A.roll(s) + 0.30 * Math.sin(s * 1.15) * gliding);
    o.glow = 1 + 0.55 * A.kindle.reduce((g, k) => g + (s > k ? Math.exp(-(s - k) * 3.2) * smooth(s, k, k + 0.12) : 0), 0);     // flares as it lights each picture
    const home = smooth(s, LOCK - 0.40, LOCK), k = s - LOCK;
    if (home > 0) { o.c = V.mix(o.c, SIGN, home); o.q = Q.slerp(o.q, LEFT, home); }
    if (k > 0) { o.len = HUNG; o.glow = 0.16 + 0.84 * Math.exp(-k * 2.4); }
    return o;
  }

  // ── the spear, inside ──
  const HOLD = V.norm([-0.62, 0.42, -0.66]), PEN = aim(HOLD, [0.6, 0.2, -0.45]);        // like a pen in a right hand
  function spearIn(u) {
    if (u < WRITE[0]) {
      const spin = Math.max(0, u - SILL + 0.3), o = A.into.ride(A.down(u), 1.7 * spin * spin / (spin + 0.4)), wake = smooth(u, 0, 0.45), hung = 1 - smooth(u, 0.12, 0.6), pen = smooth(u, WRITE[0] - 0.45, WRITE[0]);
      if (hung > 0) { o.c = V.mix(o.c, SIGN, hung); o.q = Q.slerp(o.q, LEFT, hung); }
      o.c[2] += 0.07 * wake * (1 - smooth(u, 0.35, 0.9));                                  // lifts clear of the brackets first
      o.glow = mix(0.16, 1, wake);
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
  // what it leaves in the air: a soft wake off the tail, and two threads of light winding round the shaft
  function trail(way, x, size, speed, t, wound = 1) {
    const k = clamp(speed / PACE) * 0.8, n = 40, back = Math.min(5, 0.8 + speed * 0.2);
    if (k < 0.02) return;
    const soft = [], fade = [], s = Array.from({ length: n }, (_, i) => 1 - i / (n - 1));
    for (let i = 0; i < n; i++) {
      const p = way.line(x - size * 0.44 - (back * i) / (n - 1));
      soft.push(p); fade.push(s[i] * smooth(V.len(V.sub(p, S.cam.eye)), 0.5, 2.3));          // gone before it crosses the lens
    }
    S.wakes.push({ pts: soft, s: fade, width: 0.05 * size / (1 + speed * 0.04), gain: k });
    if (wound <= 0) return;
    const one = [], two = [], from = x + size * 0.36, len = size * 0.9 + back * 0.8;
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1), at = from - len * f, c = way.line(at), w = way.wing(at), a = f * len * 4.2 / Math.max(1, speed * 0.16) + t * 2.6, r = size * (0.012 + 0.062 * smooth(f, 0, 0.35) + 0.03 * f);
      const out = V.add(V.mul(w, r * Math.cos(a)), V.mul(V.cross(V.norm(V.sub(way.line(at + 0.05), c)), w), r * Math.sin(a)));
      one.push(V.add(c, out)); two.push(V.sub(c, out));
    }
    for (const pts of [one, two]) S.wakes.push({ pts, s, width: 0.017 * size, gain: k * 1.1 * wound });
  }

  const vel = (f, t) => (f(t + 0.02) - f(t - 0.02)) / 0.04;

  // look = [x, y] from the pointer or a tilting phone: slide sideways, keep the subject put
  function lens(eye, yaw, pitch, roll, fov, shift, look, hold, give, speed) {
    const f = [Math.cos(yaw) * Math.cos(pitch), Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch)], r = [Math.sin(yaw), -Math.cos(yaw), 0], c = S.cam;
    c.eye = V.add(eye, V.add(V.mul(r, look[0] * give), [0, 0, look[1] * give * 0.45]));
    c.look = V.mad(eye, f, hold); c.roll = roll; c.fov = A.vf * (1 + fov); c.shift = shift;
    S.speed = clamp(speed / 20, 0, 1) ** 1.4 * 0.075;
  }

  // ── outside ──
  function outside(s, look, t, rate = 1) {
    s = clamp(s, 0, OUT_END);
    S.time = t; S.wakes = [];
    const eye = [A.ox(s), A.oy(s), A.oz(s)], yaw = A.oyaw(s);
    const tracking = smooth(s, 3.7, WIN_S[0] - 0.3) * (1 - smooth(s, WIN_S[5] + 0.25, WIN_S[5] + 1.2)), end = smooth(s, LOCK - 1, LOCK + 0.5);
    const k = s - LOCK;
    const calm = 0.006 + 0.012 * smooth(s, 1.2, 2.2) * (1 - smooth(s, 3, 4)), sh = (a, b) => Math.sin(t * a) * Math.sin(t * b);
    eye[1] += sh(1.3, 0.7) * calm; eye[2] += sh(1.7, 0.9) * calm;
    const fwd = vel(A.ox, s) * Math.cos(yaw) + vel(A.oy, s) * Math.sin(yaw);
    lens(eye, yaw, A.opit(s), A.oroll(s), A.ofov(s), A.oshift(s),
      look, mix(mix(14, A.track + 0.4, tracking), A.poster, end), mix(0.35, 0.16, tracking) + 0.4 * end, Math.max(0, fwd * rate));
    const slide = vel(A.ox, s) * rate;
    S.pan = [clamp(Math.sign(slide) * Math.max(0, Math.abs(slide) - 1.6 * PACE) * tracking * 0.011 / A.runW, -0.14, 0.14), 0];      // blurs when it's rushed, not at its own pace

    const o = spearOut(s);
    placeSpear(o, s < 0.95 ? 0.5 : mix(1, 0.42, smooth(s, 2.6, 3.8) * (1 - smooth(s, PASS + 0.2, PASS + 1))));                              // so close to the wall it would drown itself out
    if (s > 0.95 && s < LOCK) trail(A.out, A.along(s), o.len, vel(A.along, s), t, smooth(s, 2.6, 3.6) * (1 - smooth(s, LOCK - 0.9, LOCK - 0.45)));

    S.wave[0] = s < 0.95 ? -200 : s < PASS ? Math.min(S.spear.a[0] + mix(0.5, -0.5 * o.len - 0.4, smooth(s, 2.6, 3.8)), -2.35) : -2.35;       // SqWires' own lamps come on with it, as far as the doors
    S.front = s < 0.95 ? -200 : street(s);
    S.wave[1] = s > LOCK ? k * (20 + 14 * k) : 0;
    S.wave[2] = -10;
    PHOTOS.forEach((n, i) => { S.photo[n] = seg(s, A.kindle[i], A.kindle[i] + 0.85); });
    S.picture = 0; S.names = 0; S.nameLight = [0, 0, 0, 0];
    S.door = 0; S.inside = 0; S.showExt = true; S.showHall = false; S.sky = true;
    S.town = s < 5.4;
    S.mirror = mix(0, 0.14, smooth(s, 3.9, 4.5) * (1 - smooth(s, WIN_S[5] + 0.35, WIN_S[5] + 0.95)));
    S.arch = s < 5 ? mix(0.30, 0.235, A.tall) : 0; S.archDir = [1, 0, 0];
    S.moonDir = V.norm(s < 7 ? [1, mix(-0.30, -0.105, A.tall), mix(0.30, 0.50, A.tall)] : A.moon);
    S.cityGlow = 0.55;
    S.exposure = mix(1.55, 1.38, tracking);
    S.vignette = mix(0.62, 0.5, tracking);
    S.bloom = 0.036; S.blur = 0;
    return S;
  }

  // ── inside ── u: seconds since the password, q: page scroll (0 names, 1 form, 2 the last view)
  function inside(u, q, look, t) {
    S.time = t; S.wakes = [];
    const w = clamp(u, 0, IN_END);
    let y = A.iy(w), z = A.iz(w), shift = A.ishift(w), blur = 0, dim = 1;
    const form = smooth(q, 0.10, 0.95), out = smooth(q, 1.08, 1.96), rise = smooth(out, 0.62, 1);
    if (q > 0) {
      y = mix(mix(y, 12.4, form), A.last.y, ease.inOut(out) * 0.6 + out * 0.4);
      z = mix(mix(z, 1.72, form), A.last.z, rise);
      shift = mix(mix(shift, 0, form), A.last.shift, rise);
      blur = 0.92 * smooth(q, 0.35, 0.95) * (1 - smooth(q, 1.06, 1.35)); dim = mix(1, 0.5, blur);
    }
    const outdoors = y < -0.35;
    S.pan = [0, 0];
    lens([Math.sin(t * 1.1) * Math.sin(t * 0.63) * 0.006, y, z + Math.sin(t * 0.9) * 0.004], Math.PI / 2, 0, 0, q > 0 ? 0 : A.ifov(w), shift,
      look, outdoors ? 14 : Math.max(4, 25.6 - y), outdoors ? 0.5 : 0.30, q > 0 ? 0 : Math.max(0, vel(A.iy, w)));

    const home = q > 1.5;                                        // by the time we look up, it is back above the sign
    const o = home ? { c: SIGN, q: LEFT, len: HUNG, glow: 0.16 } : spearIn(u < IN_END ? u : 99);
    placeSpear(o, u < WRITE[0] ? 1.15 : 0.5);
    if (u > 0.12 && u < WRITE[0]) trail(A.into, A.down(u), o.len, vel(A.down, u), t, smooth(u, 0.3, 0.7) * (1 - smooth(u, SILL - 0.35, SILL)));
    S.nib = o.writing ? o.nib : null;

    S.wave[0] = S.front = 200; S.wave[1] = 99;
    S.wave[2] = u > IN_END ? 60 : u < DOORS ? -4 : Math.max(-4, A.into.line(A.down(u))[1]) + 1.6 + Math.max(0, u - 3.4) * 14;
    PHOTOS.forEach((n) => { S.photo[n] = 1; });
    S.picture = seg(u, 3.3, 4.3);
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
