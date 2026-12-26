// The choreography. One take, in two halves:
//   outside(s)      down the street, past the windows, back to face the doors
//   inside(u, q)    through the doors and up the room; q then follows the page scroll
// Both are pure functions of their clock, so the shot can be paused, scrubbed or rewound.
import { V, M, clamp, mix, seg, smooth, ease, curve } from './gl.js';
import { PHOTOS } from './world.js';

const WIN_X = [-20.2, -16.9, -13.6, -10.3, -7.0, -3.7];
export const WIN_S = [4.70, 5.85, 7.00, 8.15, 9.30, 10.45];
export const LOCK = 12.6;           // the spear slams home above the sign
export const OUT_END = 13.6;
export const WRITE = [2.75, 5.95];  // seconds spent writing their names
export const IN_END = 7.2;
const SIGN = [0, -0.25, 8.42], HUNG = 4.35;       // on its brackets, and how long it is there
const START_X = -66, LANE = -8.4;
const SPEAR = 3.2;
const WALL = 27;                    // end of the hall
const T0 = LOCK - 1.55;             // leaves the last window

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

export function createJourney(world) {
  let A = null;                     // everything that depends on the shape of the screen
  let raw = null, pen = null;

  const S = {
    cam: { eye: [0, 0, 0], look: [0, 1, 0], roll: 0, fov: 1, shift: 0 }, spear: { show: 1, glow: 0, amb: 1, len: SPEAR, m: M.id(), a: [0, 0, 0], b: [1, 0, 0], light: [0, 0, 0] },
    wave: [-200, 0, -10], front: -200, door: 0, photo: {}, picture: 0, names: 0, namesM: M.id(), nameWidth: 0.05, nameGain: 1, nameLight: [0, 0, 0, 0],
    moon: [1.7, 1.8, 2.1], lamp: [1.12, 1.0, 0.92], moonIn: [0.9, 0.95, 1.1], lampIn: [1.55, 1.38, 1.22], bulbs: 1, bulbsIn: 1,
    fog: [0.0068, 0.0078, 0.0125, 0.0105], fogIn: [0.010, 0.007, 0.005, 0.010], wet: 1, cityGlow: 0.6,
    moonDir: [0, 1, 0], archDir: [1, 0, 0], arch: 0, mirror: 0, exposure: 1.5, bloom: 0.034, blur: 0, speed: 0, pan: [0, 0],
    vignette: 0.55, fade: 1, flash: 0, sat: 1.10, inside: 0, sky: true, town: true, showExt: true, showHall: false, wakes: [], time: 0,
  };

  // How far to slide the picture so `z0` (at a plane `h` metres tall in view) sits `f` of the way up the screen.
  const shiftFor = (z0, f, h, eyeZ) => -(z0 - f * h + h / 2 - eyeZ) / (h / 2);

  function layout(asp) {
    const tall = clamp((1.05 - asp) / 0.55);                    // 0 desktop … 1 phone
    const vf = mix(46, 66, tall) * Math.PI / 180, tv = Math.tan(vf / 2), th = tv * asp;

    const track = Math.min(3.2, Math.max(0.80 / th, 1.62 / tv));
    const trackFov = 2 * Math.atan(Math.max(0.80 / asp, 1.62) / track) / vf - 1;
    const ph = Math.max(7.4 / asp, mix(15.2, 17.4, tall)), poster = ph / 2 / tv, pz = 1.6;
    const low = mix(0.315, 0.215, tall), pshift = shiftFor(0.14, low, ph, pz);
    const moon = [mix(0.66, 0.70, tall) * th, 1, (0.14 + ph * (1 - low - mix(0.15, 0.056, tall)) - pz) / poster];     // out of the way of the words
    const hh = Math.max(7.25, 3.5 / asp), hero = hh / 2 / tv, hz = 1.62;
    const hshift = shiftFor(0.19, mix(0.275, 0.262, tall), hh, hz);
    const last = { y: -14, z: 6.2 };
    last.shift = shiftFor(9.95, mix(0.42, 0.37, tall), 2 * 14 * tv, last.z);
    const introW = mix(0.40, 0.74, tall), introD = SPEAR / 2 / th / introW;      // side-on spear, same width as the loading mark
    A = { asp, tall, vf, tv, th, track, trackFov, poster, pz, pshift, hero, hz, hshift, last, introD, introW, moon, heroY: WALL - hero };

    // ── camera, outside ──
    const wx = WIN_S.map((t, i) => [t, WIN_X[i], 0.75]), w0 = WIN_S[0], w5 = WIN_S[5];
    A.ox = curve([[0, START_X, 0], [0.85, START_X + 0.4, 0.6], [1.5, -60.5], [2.4, -45.5], [3.3, -30], [w0 - 0.8, -23.3], ...wx, [w5 + 0.75, -2.6], [LOCK - 0.3, -0.12], [LOCK + 0.5, 0, 0]]);
    A.oy = curve([[0, LANE, 0], [2.3, LANE, 0], [3.5, -6.6], [w0 - 0.3, -track, 0], [w5 + 0.25, -track, 0], [w5 + 1.15, mix(-track, -poster, 0.52)], [LOCK - 0.1, -poster + 0.2], [LOCK + 0.6, -poster, 0]]);
    A.oz = curve([[0, 1.5, 0], [0.9, 1.42], [1.7, 0.95, 0], [2.9, 1.25], [w0 - 0.4, 1.95, 0], [w5 + 0.25, 1.95, 0], [LOCK - 0.6, 2.2, 0], [LOCK + 0.6, pz, 0]]);
    A.oyaw = curve([[0, 0, 0], [2.7, 0, 0], [3.4, 0.42], [w0 - 0.3, Math.PI / 2, 0], [OUT_END, Math.PI / 2, 0]]);
    A.opit = curve([[0, 0, 0], [1.0, 0.03], [2.4, mix(0.05, 0.13, tall), 0], [4.2, 0, 0], [OUT_END, 0, 0]]);
    A.oroll = curve([[0, 0, 0], [2.7, 0, 0], [3.5, -0.085, 0], [4.4, 0, 0], [w5 + 0.3, 0, 0], [w5 + 1.05, 0.03, 0], [LOCK - 0.05, 0, 0]]);
    A.ofov = curve([[0, 0, 0], [0.9, 0], [1.9, 0.22, 0], [3.0, 0.17], [w0 - 0.3, trackFov, 0], [w5 + 0.25, trackFov, 0], [LOCK - 0.4, 0, 0]]);
    A.oshift = curve([[0, 0, 0], [w5 + 0.25, 0, 0], [LOCK, pshift], [LOCK + 0.6, pshift, 0]]);

    // ── camera, inside ──
    A.iy = curve([[0, -poster, 0], [0.75, -poster + 0.35, 1.4], [1.45, mix(-poster, 0, 0.5)], [1.95, -0.9], [2.6, 7.2], [3.5, 14.0], [4.6, A.heroY - 2.0], [6.4, A.heroY, 0]]);
    A.iz = curve([[0, pz, 0], [1.0, pz], [1.9, 1.62, 0], [2.7, 1.80, 0], [4.4, hz, 0], [7, hz, 0]]);
    A.ishift = curve([[0, pshift, 0], [0.7, pshift, 0], [1.65, -0.02], [2.4, 0, 0], [4.6, hshift * 0.8], [6.4, hshift, 0]]);
    A.ifov = curve([[0, 0, 0], [0.8, 0], [1.7, 0.18, 0], [2.6, 0.15], [4.0, 0, 0], [7, 0, 0]]);

    // ── their names: one line of light under the picture ──
    const nd = hero - 1.2;
    A.name = { w: Math.min(2 * nd * th * 0.88, 3.7), y: WALL - 1.2, d: nd };
    const onScreen = (z) => hz + (z - hz) * nd / hero;            // height out here that lines up with `z` on the wall
    A.line = onScreen(0.93);                                    // just above the candles
    A.hang = [0, A.name.y, onScreen(4.99)];                     // just above the frame
    A.hangLen = Math.min(3.0, 1.8 * nd * th);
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

  // ── the spear, outside ──
  const hover = [...WIN_X.map((x) => x + 0.35), 0.9], GO = 0.38;      // leaves each window this long before the camera is square to it
  const LAND = WIN_S[0] - 0.75;                                   // in front of the first window
  const go = curve([[0.95, 0, 0.02], [1.25, 0.16], [1.65, 0.53], [2.15, 0.84], [2.8, 0.965], [3.4, 0.995], [LAND, 1, 0]]);
  const goY = curve([[0.95, LANE, 0], [1.75, LANE, 0], [2.6, -4.4], [3.4, -0.62, 0]]);
  const goZ = curve([[0.95, 1.22, 0], [1.6, 2.0], [2.2, 2.7, 0], [3.0, 2.4], [3.6, 2.15, 0]]);
  // street lamps catch in a line and run on to the Arch
  const street = curve([[0.95, START_X + 4, 8], [1.25, -50], [1.55, -24], [1.95, 25], [2.35, 90], [2.7, 130, 0]]);
  const flip = curve([[T0, 0, 0], [T0 + 0.35, 0.45], [T0 + 1.2, 2.62], [LOCK, 3, 0]]);
  const upX = curve([[T0, 0.9, 0], [T0 + 0.5, 1.5, 0], [T0 + 1.2, 0.3], [LOCK, 0, 0]]);
  const upY = curve([[T0, -0.62, 0], [T0 + 0.55, -3.6, 0], [T0 + 1.15, -3.3], [LOCK, SIGN[1], 0]]);
  const upZ = curve([[T0, 2.15, 0], [T0 + 0.6, 5.0], [T0 + 1.2, 9.0, 0], [LOCK, SIGN[2], 0]]);

  function spearOut(s) {
    const o = { len: SPEAR, glow: 0.35 };
    if (s < 0.95) {                                               // turns from the loading pose to point down the street
      const t = ease.inOut(seg(s, 0.18, 0.80)), back = smooth(s, 0.55, 0.95);
      const a = mix(Math.PI / 2, 0, t), roll = -t * 0.9;
      o.c = [START_X + A.introD - back * 1.5, LANE, mix(1.5, 1.22, t) - 0.02 * Math.sin(s * 3)];
      o.q = aim([Math.cos(a), Math.sin(a), 0.05 * t], V.norm([-Math.sin(a) * Math.sin(roll), Math.cos(a) * Math.sin(roll), Math.cos(roll)]));
      o.glow = 0.12 + 0.75 * back;
      return o;
    }
    if (s < LAND) {
      const x0 = START_X + A.introD - 1.5, w = (x) => smooth(x, 0.95, 1.5) * (1 - smooth(x, 2.4, 3.2));
      const at = (x) => [mix(x0, hover[0], go(x)), goY(x) + 0.28 * Math.sin((x - 0.95) * 4.2) * w(x), goZ(x) + 0.14 * Math.sin((x - 0.95) * 5.7) * w(x)];
      o.c = at(s);
      let d = V.sub(at(s + 0.02), at(s - 0.02));
      d = V.norm(V.add(V.norm(d), V.mul([1, 0, 0], 0.6 + 4 * smooth(s, 3.0, LAND))));
      const r = (s - 0.95) * 7.5 - 0.9, rr = s > 3.0 ? mix(r, Math.PI * Math.round(r / Math.PI), smooth(s, 3.0, LAND)) : r;
      const side = V.norm(V.cross(d, [0, 0, 1])), up = V.cross(side, d);
      o.q = aim(d, V.add(V.mul(up, Math.cos(rr)), V.mul(side, Math.sin(rr))));
      o.glow = 1;
      return o;
    }
    if (s < T0) {                                                 // waits by the next window, then darts on and leaves it burning
      let i = 0;
      while (i < 6 && s > WIN_S[i] - GO) i++;
      const t0 = i ? WIN_S[i - 1] - GO : 0, t = i ? ease.outExpo(seg(s, t0, t0 + 0.5)) : 1, next = (WIN_S[i] ?? 99) - GO;
      const wind = smooth(s, next - 0.26, next) * 0.30;                     // draws back before each dart
      o.c = [(i ? mix(hover[i - 1], hover[i], t) : hover[0]) - wind, -0.62 - 0.05 * Math.sin(s * 5), 2.15 + 0.05 * Math.sin(s * 3.1)];
      o.q = aim([1, 0, 0.05 * Math.sin(s * 2.7)], [0, -0.35 * (1 - t), 1]);
      o.glow = 0.55 + 0.6 * (1 - t) + wind * 1.4;
      return o;
    }
    // twirls up and into the brackets
    const t = seg(s, T0, LOCK), a = flip(s) * Math.PI, tilt = Math.sin(t * Math.PI) * 0.7;
    const buzz = s > LOCK ? Math.exp(-(s - LOCK) * 9) * Math.sin((s - LOCK) * 95) * 0.045 : 0;
    o.c = [upX(s), upY(s), upZ(s) + buzz];
    o.len = mix(SPEAR, HUNG, smooth(t, 0.35, 0.95));
    const d = V.norm([Math.cos(a), Math.sin(a) * Math.sin(tilt) * -0.6, Math.sin(a) * Math.cos(tilt)]);
    o.q = s >= LOCK ? LEFT : Q.slerp(aim(d, V.norm([-Math.sin(a), 0, Math.cos(a) * (flip(s) > 2.5 ? -1 : 1)])), LEFT, smooth(s, LOCK - 0.28, LOCK - 0.02));
    o.glow = s < LOCK ? 0.9 : 0.16 + 1.5 * Math.exp(-(s - LOCK) * 3.2);
    return o;
  }

  // ── the spear, inside ──
  const FWD = aim([0, 1, 0], [0, 0, 1]);
  const diveY = curve([[0, SIGN[1], 0], [0.22, -0.95], [0.62, -4.3], [0.95, -3.6, 0]]);
  const diveZ = curve([[0, SIGN[2], 0], [0.22, 8.75, 0], [0.62, 4.4], [0.95, 1.85, 0]]);
  const flyY = curve([[0.95, -3.6, 0], [1.18, 0.6], [1.75, 14.5], [2.15, 23.4], [2.42, 25.0, 0]]);
  const HOLD = V.norm([-0.62, 0.42, -0.66]), PEN = aim(HOLD, [0.6, 0.2, -0.45]);        // like a pen in a right hand
  function spearIn(u) {
    const o = { len: SPEAR, glow: 1 };
    if (u < 0.95) {
      const t = smooth(u, 0.12, 0.82);
      o.c = [0.25 * Math.sin(u * 5) * (1 - t), diveY(u), diveZ(u)];
      o.q = Q.slerp(LEFT, FWD, t);
      o.len = mix(HUNG, SPEAR, t);
      o.glow = 0.3 + 0.9 * t;
      return o;
    }
    const weave = smooth(Math.min(u, 2.42), 1.3, 1.8);
    if (u < 2.42) {
      const r = (u - 0.95) * 9;
      o.c = [0.5 * Math.sin((u - 0.95) * 3.4) * weave, flyY(u), 1.85 + 0.35 * smooth(u, 1.3, 2.2) + 0.12 * Math.sin(u * 6)];
      o.q = aim([0.16 * Math.cos((u - 0.95) * 3.4) * weave, 1, 0.03], [Math.sin(r), 0, Math.cos(r)]);
      return o;
    }
    // writes, then hangs itself above the picture the way it does outside
    const penLen = A.name.w * 0.44, n = nibAt(written(u) * pen.total);
    const e0 = smooth(u, 2.42, WRITE[0]), e1 = smooth(u, WRITE[1] + 0.05, WRITE[1] + 1.0);
    const from = [0.5 * Math.sin(1.47 * 3.4), 25.0, 2.35 + 0.12 * Math.sin(2.42 * 6) - 0.15];
    o.c = V.mix(V.mix(from, V.mad(n.p, HOLD, -penLen / 2), e0), A.hang, e1);
    o.c[1] -= Math.sin(e1 * Math.PI) * 0.5;
    o.q = Q.slerp(Q.slerp(FWD, PEN, e0), LEFT, e1);
    o.len = mix(mix(SPEAR, penLen, e0), A.hangLen, e1);
    o.glow = mix(1.0, 0.2, e1);
    o.nib = n.p; o.writing = n.down && u > WRITE[0] && u < WRITE[1];
    return o;
  }

  function placeSpear(o, light = 1) {
    const [x, y, z] = Q.axes(o.q), sp = S.spear, g = o.glow * light;
    sp.m = M.basis(x, y, z, o.c); sp.len = o.len; sp.glow = o.glow;
    sp.a = V.mad(o.c, x, -o.len / 2); sp.b = V.mad(o.c, x, o.len / 2);
    sp.light = [2.6 * g, 1.18 * g, 0.36 * g];
    sp.amb = 0.8 + o.glow * 0.5;
  }
  function wakeFrom(fn, t, span, width, gain = 1, n = 34) {
    const pts = [], s = [];
    let len = 0, prev = null;
    for (let i = 0; i < n; i++) {
      const o = fn(Math.max(0, t - (i / (n - 1)) * span)), p = V.mad(o.c, Q.axes(o.q)[0], o.len * 0.46), step = prev ? V.len(V.sub(p, prev)) : 1;
      if (prev) len += step;
      if (step < 1e-4) continue;
      pts.push(p); s.push(1 - i / (n - 1)); prev = p;
    }
    if (pts.length > 2 && len > 0.25) S.wakes.push({ pts, s, width, gain: clamp(len / 5) * gain });
  }

  const flicker = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : [0.5, 0.05, 1.5, 0.35, 1.7, 1.35, 1.15, 1.05][Math.min(7, Math.floor(t * 8))]);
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
    const hit = s > LOCK ? Math.exp(-(s - LOCK) * 5.5) : 0, k = s - LOCK;
    const calm = 0.006 + 0.012 * smooth(s, 1.2, 2.2) * (1 - smooth(s, 3, 4)), sh = (a, b) => Math.sin(t * a) * Math.sin(t * b);
    eye[1] += sh(1.3, 0.7) * calm; eye[2] += sh(1.7, 0.9) * calm + hit * 0.07 * Math.sin(k * 70);
    const fwd = vel(A.ox, s) * Math.cos(yaw) + vel(A.oy, s) * Math.sin(yaw);
    lens(eye, yaw, A.opit(s) + hit * 0.006 * Math.sin(k * 58), A.oroll(s) + hit * 0.007 * Math.sin(k * 49), A.ofov(s), A.oshift(s),
      look, mix(mix(14, A.track + 0.4, tracking), A.poster, end), mix(0.35, 0.16, tracking) + 0.4 * end, Math.max(0, fwd * rate));
    S.pan = [clamp(vel(A.ox, s) * rate * tracking * 0.011 / (2 * A.track * Math.tan(S.cam.fov / 2) * A.asp), -0.14, 0.14), 0];

    const o = spearOut(s);
    placeSpear(o, s < 0.95 ? 0.5 : 1);
    if (s > 0.95 && s < LOCK + 0.3) wakeFrom(spearOut, s, s < LAND ? 0.34 : 0.26, s < LAND ? 0.20 : 0.11, tracking > 0.5 ? 0.55 : 1);

    S.wave[0] = s < 0.95 ? -200 : s < T0 ? Math.min(o.c[0] + 1.2, -2.35) : -2.35;
    S.front = s < 0.95 ? -200 : street(s);
    S.wave[1] = s > LOCK ? k * 34 : 0;
    S.wave[2] = -10;
    PHOTOS.forEach((n, i) => { S.photo[n] = Math.max(0.0015, flicker(seg(s, WIN_S[i] - GO + 0.03, WIN_S[i] - GO + 0.36))); });
    S.picture = 0; S.names = 0; S.nameLight = [0, 0, 0, 0];
    S.door = 0; S.inside = 0; S.showExt = true; S.showHall = false; S.sky = true;
    S.town = s < 5.4;
    S.mirror = mix(0, 0.14, smooth(s, 3.9, 4.5) * (1 - smooth(s, WIN_S[5] + 0.35, WIN_S[5] + 0.95)));
    S.arch = s < 5 ? mix(0.30, 0.235, A.tall) : 0; S.archDir = [1, 0, 0];
    S.moonDir = V.norm(s < 7 ? [1, mix(-0.30, -0.105, A.tall), mix(0.30, 0.50, A.tall)] : A.moon);
    S.cityGlow = 0.55;
    S.exposure = mix(1.55, 1.38, tracking) * (1 + 0.5 * hit);
    S.vignette = mix(0.62, 0.5, tracking);
    S.bloom = 0.036; S.flash = hit * 0.04; S.blur = 0;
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
    const burst = u < IN_END ? Math.exp(-Math.max(0, u - 0.86) * 2.6) * smooth(u, 0.80, 0.90) : 0;
    lens([Math.sin(t * 1.1) * Math.sin(t * 0.63) * 0.006, y, z + Math.sin(t * 0.9) * 0.004 + burst * 0.03 * Math.sin(u * 60)], Math.PI / 2, 0, 0, q > 0 ? 0 : A.ifov(w), shift,
      look, outdoors ? 14 : Math.max(4, 25.6 - y), outdoors ? 0.5 : 0.30, q > 0 ? 0 : Math.max(0, vel(A.iy, w)));

    const home = q > 1.5;                                        // by the time we look up, it is back above the sign
    const o = home ? { c: SIGN, q: LEFT, len: HUNG, glow: 0.16 } : spearIn(u < IN_END ? u : 99);
    placeSpear(o, u < WRITE[0] ? 1.15 : 0.5);
    if (u < 2.75) wakeFrom(spearIn, w, 0.24, 0.15);
    S.nib = o.writing ? o.nib : null;

    S.wave[0] = S.front = 200; S.wave[1] = 99;
    S.wave[2] = u > IN_END ? 60 : u < 1.0 ? -4 : flyY(Math.min(u, 2.42)) + Math.max(0, u - 2.2) * 14;
    PHOTOS.forEach((n) => { S.photo[n] = 1; });
    S.picture = flicker(seg(u, 2.0, 2.5));
    const p = seg(u, ...WRITE);
    S.names = u > WRITE[1] ? 1e3 : p > 0 ? written(u) * pen.total : 0;
    S.nameGain = 0.95;
    S.nameLight = [0, pen.o[1], pen.o[2], 0.8 * p];
    S.door = mix(ease.outBack(seg(u, 0.80, 1.50)) * 1.72, 0, smooth(q, 1.60, 1.85));
    S.inside = seg(u, 0.80, 1.1) * (1 - smooth(q, 1.6, 1.9));
    S.showExt = y < 2.4; S.town = false;
    S.showHall = S.door > 0.004 || !outdoors;
    S.sky = S.showExt;
    S.mirror = outdoors ? 0 : 0.19;
    const last = smooth(q, 1.3, 1.6);
    S.arch = last > 0 ? mix(0.54, 0.50, A.tall) : 0; S.archDir = [0, 1, 0];
    S.moonDir = V.norm(last > 0 ? [0, 1, mix(0.34, 0.30, A.tall)] : A.moon);
    S.exposure = mix(1.5, 1.42, smooth(y, -3, 4)) * dim * (1 + burst * 0.25);
    S.bloom = 0.036 + burst * 0.02;
    S.flash = burst * 0.02;
    S.blur = blur; S.vignette = 0.55; S.cityGlow = 0.55;
    return S;
  }

  return { S, layout, setNames, outside, inside, get A() { return A; } };
}
