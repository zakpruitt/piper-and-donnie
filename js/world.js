// Loads the baked world and draws one frame of it. Knows nothing about the story:
// js/journey.js decides where the camera, spear and lights are.
import * as G from './gl.js';
import * as SH from './shaders.js';

const { V, M } = G;
const BASE = 'assets/world/';
export const PHOTOS = ['dublin', 'guinness', 'hot-chocolate', 'causeway-camera', 'causeway-kiss', 'ring'];
const HINGE = { doorL: [-1.82, 0.19], doorR: [1.82, 0.19] };
// where the framed prints hang in the hall: side, y, y, in the order tools/prints.py packs them
const PRINTS = [[-1, 2.4], [1, 6.4], [-1, 10.4], [1, 14.4], [-1, 18.4], [1, 22.3]].flatMap(([side, y]) => [[side, y - 0.62], [side, y + 0.62]]);

const BULB = { //        radius, colour
  lantern: [0.070, [1.9, 1.10, 0.46]], shade: [0.055, [2.0, 1.25, 0.60]], string: [0.027, [1.35, 0.82, 0.38]], festoon: [0.036, [1.45, 0.88, 0.42]],
  fairy: [0.0105, [1.5, 0.98, 0.52]], flame: [0.0155, [1.7, 0.80, 0.26]], pendant: [0.052, [1.7, 1.05, 0.50]], uplight: [0.030, [1.5, 0.70, 0.20]],
};
const MAT = {
  brick: { bump: 1.0, relief: 0.55 }, rowlock: { bump: 1.0, relief: 0.55 }, timber: { bump: 0.8, relief: 0.3 }, ceil: { bump: 0.5, relief: 0 },
  sign: { bump: 0, gloss: 0.12 }, flat: { bump: 0, tex: 0 },
  pavers: { bump: 0.75, wet: 0.9, lod: 2.2, pud: [0.44, 0.62] }, asphalt: { bump: 0.8, wet: 0.95, lod: 2.3, pud: [0.47, 0.60], street: 1 }, floor: { bump: 0.35, wet: 0.55, lod: 2.6, pud: [0.2, 0.9] },
};

// phones drop requests; try again before giving up
async function get(url, as, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return await r[as]();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((ok) => setTimeout(ok, 300 * i * i));
    }
  }
}

async function bitmap(url) {
  const b = await get(url, 'blob');
  if (self.createImageBitmap) {
    try { return await createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch { /* older Safari */ }
  }
  const im = new Image();
  im.src = URL.createObjectURL(b);
  await im.decode();
  return im;
}

export async function createWorld(canvas, { mobile = false, safe, onProgress = () => {} } = {}) {
  const gl = G.context(canvas);
  if (!gl) return null;
  const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

  // ── programs (kick off compiles before anything else) ──
  const P = {
    solid: G.program(gl, SH.world.vs, SH.world.fs(false), 'solid'), wet: G.program(gl, SH.world.vs, SH.world.fs(true), 'wet'),
    sky: G.program(gl, SH.sky.vs, SH.sky.fs, 'sky'), glow: G.program(gl, SH.glow.vs, SH.glow.fs, 'glow'), pane: G.program(gl, SH.pane.vs, SH.pane.fs, 'pane'),
    photo: G.program(gl, SH.photo.vs, SH.photo.fs, 'photo'), print: G.program(gl, SH.print.vs, SH.print.fs, 'print'), spear: G.program(gl, SH.spear.vs, SH.spear.fs, 'spear'),
    names: G.program(gl, SH.ribbon.vs, SH.ribbon.names, 'names'), trace: G.program(gl, SH.ribbon.vs, SH.ribbon.trace, 'trace'), wake: G.program(gl, SH.ribbon.vs, SH.ribbon.wake, 'wake'),
    spark: G.program(gl, SH.spark.vs, SH.spark.fs, 'spark'), flare: G.program(gl, SH.flare.vs, SH.flare.fs, 'flare'), glass: G.program(gl, SH.glass.vs, SH.glass.fs, 'glass'),
    down: G.program(gl, SH.down.vs, SH.down.fs, 'down'), up: G.program(gl, SH.up.vs, SH.up.fs, 'up'), final: G.program(gl, SH.final.vs, SH.final.fs, 'final'),
  };
  const empty = gl.createVertexArray();
  const black = G.texture(gl, null);
  const tex = {};          // name → texture
  const part = {};         // ext / hall geometry
  const photos = { proposal: { c: [0, 26.99, 2.98], h: [1.24, 1.498] } };   // name → { p, d, c: centre, h: half size }
  const I = M.id();

  // ── loading ──
  let done = 0, total = 0;
  const track = (w, p) => { total += w; return p.then((v) => { done += w; onProgress(done / total); return v; }); };
  const worker = new Worker(new URL('./loader.worker.js', import.meta.url));
  const waiting = new Map();
  worker.onmessage = ({ data }) => { const [ok, no] = waiting.get(data.url); data.error ? no(new Error(data.error)) : ok(data); };
  const bin = (name) => new Promise((ok, no) => {
    const url = new URL(BASE + name + '.bin', document.baseURI).href;
    waiting.set(url, [ok, no]);
    worker.postMessage({ url, zip: 'DecompressionStream' in self });
  });
  const surface = async (n, w, normal = true) => {
    const [c, b] = await Promise.all([track(w, bitmap(`${BASE}${n}_c.webp`)), normal ? track(w, bitmap(`${BASE}${n}_n.webp`)) : null]);
    tex[n + '_c'] = G.texture(gl, c, { srgb: true, repeat: true, mips: true });
    tex[n + '_n'] = b ? G.texture(gl, b, { repeat: true, mips: true }) : black;
  };
  const lightmap = async (n, w) => { tex[n] = G.texture(gl, await track(w, bitmap(`${BASE}${n}.webp`))); };
  const loadPhoto = async (n) => {
    const [p, d] = await Promise.all([bitmap(`${BASE}${n}.webp`), bitmap(`${BASE}${n}_d.webp`)]);
    await nextFrame();
    photos[n].p = G.texture(gl, p, { mips: true });
    photos[n].d = G.texture(gl, d);
  };

  // `pause` lets a frame or two through between the big uploads, for when they're already out walking
  async function upload(d, pause = () => {}) {
    const { head } = d;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    G.buffer(gl, d.verts);
    [[4, gl.UNSIGNED_SHORT, false, 0], [4, gl.BYTE, true, 8], [2, gl.SHORT, false, 12], [2, gl.UNSIGNED_SHORT, true, 16], [4, gl.UNSIGNED_BYTE, true, 20], [4, gl.UNSIGNED_BYTE, true, 24], [4, gl.UNSIGNED_BYTE, true, 28]]
      .forEach(([n, t, norm, off], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, norm, 32, off); });
    gl.bindVertexArray(null);
    await pause();
    gl.bindVertexArray(vao);
    G.buffer(gl, d.idx, gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(null);
    await pause();

    // bulbs
    const L = head.lights, f = new Float32Array(L.length * 8);
    L.forEach(([x, y, z, k, s], i) => {
      const [r, c] = BULB[k];
      f.set([x, y, z, r * (k === 'lantern' ? s : k === 'fairy' ? 0.7 + 0.5 * s : 1), ...c, Math.random() * 0.98 + (k === 'flame' ? 1.01 : 0)], i * 8);
    });
    const bulbs = gl.createVertexArray();
    gl.bindVertexArray(bulbs);
    G.buffer(gl, f);
    [[3, 0], [1, 12], [3, 16], [1, 28]].forEach(([n, off], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, off); gl.vertexAttribDivisor(i, 1); });
    gl.bindVertexArray(null);

    await pause();

    // windows that aren't photos
    const KIND = { curtain: 0, transom: 1, doorglass: 1, house: 2, door: 2, night: 3 };
    const groups = {};
    for (const p of head.panes) {
      if (p.kind === 'photo') { photos[p.photo] = { c: p.c, h: [p.hw, p.hh] }; continue; }
      (groups[p.group || 'main'] ||= []).push(p);
    }
    const pv = [], ranges = {};
    for (const g in groups) {
      const start = pv.length / 9;
      for (const p of groups[g]) {
        const [x, y, z] = p.c, ax = p.n === 0 ? [0, 1] : [1, 0], kv = [KIND[p.kind], p.seed, p.lit ? 1 : 0, p.hw / p.hh];
        for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) pv.push(x + ax[0] * (a * 2 - 1) * p.hw, y + ax[1] * (a * 2 - 1) * p.hw, z + (b * 2 - 1) * p.hh, a, b, ...kv);
      }
      ranges[g] = [start, pv.length / 9 - start];
    }
    const panes = gl.createVertexArray();
    gl.bindVertexArray(panes);
    G.buffer(gl, new Float32Array(pv));
    [[3, 0], [2, 12], [4, 20]].forEach(([n, off], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 36, off); });
    gl.bindVertexArray(null);
    return { head, vao, bulbs, nb: L.length, panes, ranges };
  }

  function wineGlasses(at) {
    const prof = [[0.0, 0], [0.034, 0.001], [0.033, 0.004], [0.006, 0.010], [0.0042, 0.03], [0.0042, 0.085], [0.012, 0.095], [0.034, 0.115], [0.041, 0.145], [0.038, 0.180], [0.033, 0.205]];
    const S = 12, v = [], ix = [];
    prof.forEach(([r, h], i) => {
      const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)], t = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let j = 0; j <= S; j++) { const q = (j / S) * Math.PI * 2, c = Math.cos(q), s = Math.sin(q), n = (b[1] - a[1]) / t; v.push(r * c, r * s, h, n * c, n * s, -(b[0] - a[0]) / t); }
    });
    for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < S; j++) { const k = i * (S + 1) + j; ix.push(k, k + 1, k + S + 2, k, k + S + 2, k + S + 1); }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    G.buffer(gl, new Float32Array(v));
    [0, 1].forEach((i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); });
    G.buffer(gl, new Float32Array(at.flat()));
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 12, 0); gl.vertexAttribDivisor(2, 1);
    G.buffer(gl, new Uint16Array(ix), gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(null);
    return { vao, n: ix.length, count: at.length };
  }

  async function hangPrints() {
    const im = await bitmap(`${BASE}prints.webp`), v = [];
    PRINTS.forEach(([side, y], i) => {
      const x = side * 4.983, u = i % 4 / 4, t = Math.floor(i / 4) / 3;                // left to right runs up the hall on one wall and back down on the other
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) v.push(x, y - side * (a * 2 - 1) * 0.24, 2.35 + (b * 2 - 1) * 0.34, u + a / 4, t + (1 - b) / 3);
    });
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    G.buffer(gl, new Float32Array(v));
    [[3, 0], [2, 12]].forEach(([n, off], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 20, off); });
    gl.bindVertexArray(null);
    part.hall.prints = { vao, n: v.length / 5, tex: G.texture(gl, im, { mips: true }) };
  }

  let spearMesh;
  async function loadSpear() {
    const b = await track(60, get(BASE + 'spear.bin', 'arrayBuffer'));
    const [nv, ni] = new Uint32Array(b, 0, 2);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    G.buffer(gl, new Float32Array(b, 8, nv * 3));
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    G.buffer(gl, new Int8Array(b, 8 + nv * 12, nv * 4));
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 0, 0);
    G.buffer(gl, new Uint16Array(b, 8 + nv * 16, ni), gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(null);
    spearMesh = { vao, n: ni };
  }

  // ── ribbons ──
  function ribbon(max, usage) {
    const vao = gl.createVertexArray(), buf = gl.createBuffer(), ib = [];
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, max * 2 * 36, usage);
    [[3, 0], [3, 12], [3, 24]].forEach(([n, off], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 36, off); });
    gl.bindVertexArray(null);
    return {
      vao, count: 0,
      // strokes: [{ pts: [[x,y,z]…], s: [distance…] }]
      fill(strokes, round) {
        const f = [], ix = [];
        for (const { pts, s } of strokes) {
          const o = f.length / 9, end = pts.length - 1;
          let k = o;
          const pair = (p, t, at, cap) => { f.push(...p, ...t, -1, at, cap, ...p, ...t, 1, at, cap); if (k > o) ix.push(k - 2, k - 1, k, k, k - 1, k + 1); k += 2; };
          pts.forEach((p, i) => {
            const t = V.norm(V.sub(pts[Math.min(i + 1, end)], pts[Math.max(i - 1, 0)]));
            if (round && !i) pair(p, t, s[0], -1);
            pair(p, t, s[i], 0);
            if (round && i === end) pair(p, t, s[i], 1);
          });
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(f));
        gl.bindVertexArray(vao);
        if (!this.ib) this.ib = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), usage);
        gl.bindVertexArray(null);
        this.count = ix.length;
      },
    };
  }
  const wakes = [];                 // one ribbon for each light trail in the air
  let names = null, outline = null; // their names, and the light that runs round a window

  // round a window in two strokes, from the lower left corner to the upper right (sizes from tools/exterior.py)
  function drawOutline() {
    const X = 0.90, R = 1.4227, zc = 1.897, t = Math.asin(X / R), spring = zc + R * Math.cos(t);
    const soften = (p) => p.flatMap((a, i) => (i ? [V.mix(p[i - 1], a, 0.25), V.mix(p[i - 1], a, 0.75)] : [a])).concat([p.at(-1)]);
    const stroke = (corners) => {
      let p = corners, at = 0;
      for (let i = 0; i < 3; i++) p = soften(p);
      const s = p.map((a, i) => (at += i ? V.len(V.sub(a, p[i - 1])) : 0));
      return { pts: p, s: s.map((d) => (d / at) * 4.15) };                                  // both get there together
    };
    const strokes = [
      stroke([[-X, -0.10, 0.80], [-X, -0.04, 0.95], [-X, -0.035, 2.0], ...Array.from({ length: 11 }, (_, i) => { const a = (i / 5 - 1) * t; return [R * Math.sin(a), -0.035, zc + R * Math.cos(a)]; })]),
      stroke([[-X, -0.10, 0.785], [0, -0.10, 0.785], [X, -0.10, 0.785], [X, -0.04, 0.95], [X, -0.035, 2.0], [X, -0.035, spring]]),
    ];
    const r = ribbon(strokes.reduce((a, s) => a + s.pts.length + 2, 0), gl.STATIC_DRAW);
    r.fill(strokes, true);
    r.strokes = strokes;
    return r;
  }

  // ── sparks ──
  const MAXS = 900, sp = [], sf = new Float32Array(MAXS * 11);
  const sparkBuf = gl.createBuffer(), sparkVao = gl.createVertexArray();
  gl.bindVertexArray(sparkVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuf);
  gl.bufferData(gl.ARRAY_BUFFER, sf.byteLength, gl.DYNAMIC_DRAW);
  [[4, 0], [3, 16], [4, 28]].forEach(([n, off], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 44, off); gl.vertexAttribDivisor(i, 1); });
  gl.bindVertexArray(null);
  const emit = (p, v, { life = 1, size = 0.012, col = [6, 3.2, 1.1], drag = 1.2, grav = 4.5, floor = -9, twinkle = 0, streak = 0.022 } = {}) => {
    if (sp.length >= MAXS) sp.shift();
    sp.push({ p: [...p], v: [...v], t: 0, life, size, col, drag, grav, floor, twinkle, streak });
  };
  function stepSparks(dt) {
    let n = 0;
    for (const s of sp) {
      if ((s.t += dt) > s.life) continue;
      const { p, v } = s, k = Math.exp(-s.drag * dt);
      v[0] *= k; v[1] *= k; v[2] = v[2] * k - s.grav * dt;
      p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
      if (p[2] < s.floor) { p[2] = s.floor; v[2] *= -0.35; }
      sp[n++] = s;
    }
    sp.length = n;
  }
  // everything that is rebuilt each frame goes up once, then the reflection and the picture both use it
  function refill(S) {
    S.wakes.forEach((w, i) => (wakes[i] ||= ribbon(80, gl.DYNAMIC_DRAW)).fill([w]));
    if (!sp.length) return;
    let o = 0;
    for (const { p, v, t, life, size, col, twinkle, streak } of sp) {
      const a = 1 - t / life, f = Math.min(1, t * 30) * a * a * (twinkle ? 0.30 + 1.5 * Math.max(0, Math.sin(t * twinkle + life * 40)) ** 3 : 1);
      sf[o] = p[0]; sf[o + 1] = p[1]; sf[o + 2] = p[2]; sf[o + 3] = size;
      sf[o + 4] = v[0] * streak; sf[o + 5] = v[1] * streak; sf[o + 6] = v[2] * streak;
      sf[o + 7] = col[0] * f; sf[o + 8] = col[1] * f; sf[o + 9] = col[2] * f; sf[o + 10] = 1;
      o += 11;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sf, 0, o);
  }

  // ── targets ──
  let W = 0, H = 0, rt = {};
  let quality = 1, frame = 1;       // frame: share of the canvas height that is always visible
  const samples = gl.smoothing;
  function resize(force) {
    const css = canvas.getBoundingClientRect();
    frame = safe && css.height ? Math.min(1, safe() / css.height) : 1;
    const dpr = Math.min(self.devicePixelRatio || 1, mobile ? 2 : 1.75) * quality;
    let w = Math.max(2, Math.round(css.width * dpr)), h = Math.max(2, Math.round(css.height * dpr));
    const cap = Math.sqrt((mobile ? 2.1e6 : 4.2e6) / (w * h));
    if (cap < 1) { w = Math.round(w * cap); h = Math.round(h * cap); }
    if (!force && w === W && h === H) return;
    W = canvas.width = w; H = canvas.height = h;
    Object.values(rt).flat().forEach((t) => t.free());
    rt = { main: G.target(gl, W, H, { samples, depth: true }), refl: G.target(gl, W >> 1, H >> 1, { depth: true, mips: true }), chain: [], mid: G.target(gl, Math.max(2, W >> 3), Math.max(2, H >> 3)), soft: G.target(gl, Math.max(2, W >> 2), Math.max(2, H >> 2)) };
    for (let i = 1; i <= 6; i++) rt.chain.push(G.target(gl, Math.max(2, W >> i), Math.max(2, H >> i)));
  }

  // ── drawing ──
  const tri = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const doorM = { doorL: I, doorR: I };

  function surfaces(which, S, C, mirror) {
    const p = part[which];
    if (!p || !p.on) return;
    const hall = which === 'hall' ? 1 : 0, h = p.head;
    gl.bindVertexArray(p.vao);
    const lm = hall ? 'int' : 'ext';
    const base = {
      uVP: C.vp, uEye: C.eye, uClip: C.clip, uUv: h.uv, uMoon: hall ? S.moonIn : S.moon, uLamp: hall ? S.lampIn : S.lamp, uRange: [h.range.base, h.range.lamps],
      uWave: [S.wave[0], S.wave[1], S.wave[2], hall], uFront: S.front, uFog: hall ? S.fogIn : S.fog, uSa: S.spear.a, uSb: S.spear.b, uSc: S.spear.light, uTime: S.time,
      uNp: S.nameLight, uNc: [1, 0.6, 0.24],
    };
    let cur = null;
    for (const d of h.draws) {
      if (d.g === 'town' && !S.town && !MAT[d.m].wet) continue;
      const m = MAT[d.m], wet = m.wet && !mirror;
      if (mirror && m.wet) continue;                       // the ground never reflects itself
      const pr = wet ? P.wet : P.solid;
      if (cur !== pr) { pr.use(base); pr.set('tA', tex[lm + '_base']).set('tB', tex[lm + '_lamps']); cur = pr; if (wet) pr.set('tR', rt.refl.tex).set('tW', tex.asphalt_n).set('uRes', [W, H]); }
      const b = h.boxes[d.g];
      pr.set('uM', doorM[d.g] || I).set('uO', b.o).set('uS', b.s);
      const has = m.tex !== 0;
      pr.set('uTex', has ? 1 : 0).set('tC', has ? tex[d.m + '_c'] || black : black).set('tN', tex[d.m + '_n'] || black)
        .set('uBump', mirror || !tex[d.m + '_n'] || tex[d.m + '_n'] === black ? 0 : m.bump).set('uRelief', (m.relief || 0) * (hall ? -1 : 1)).set('uGloss', m.gloss || 0);
      if (wet) pr.set('uWet', m.wet * (hall ? 1 : S.wet)).set('uLod', m.lod).set('uPud', m.pud).set('uStreet', m.street || 0);
      gl.drawElements(gl.TRIANGLES, d.n, gl.UNSIGNED_INT, d.i * 4);
    }
  }

  function windows(S, C) {
    for (const which of ['ext', 'hall']) {
      const p = part[which];
      if (!p || !p.on) continue;
      gl.bindVertexArray(p.panes);
      P.pane.use({ uVP: C.vp, uEye: C.eye, uClip: C.clip, uTime: S.time, uWave: [S.wave[0], S.wave[1], S.wave[2], which === 'hall' ? 1 : 0], uFront: S.front, uFog: which === 'hall' ? S.fogIn : S.fog, uInside: S.inside });
      for (const g in p.ranges) { P.pane.set('uM', doorM[g] || I); gl.drawArrays(gl.TRIANGLES, ...p.ranges[g]); }
    }
    const pr = part.hall?.on && part.hall.prints;
    if (pr) {
      P.print.use({ uVP: C.vp, uEye: C.eye, uClip: C.clip, uExp: S.exposure, uSat: S.sat, uWave: [S.wave[0], S.wave[1], S.wave[2], 1], uFog: S.fogIn }).set('tP', pr.tex);
      gl.bindVertexArray(pr.vao);
      gl.drawArrays(gl.TRIANGLES, 0, pr.n);
    }
    P.photo.use({ uVP: C.vp, uEye: C.eye, uClip: C.clip, uExp: S.exposure, uSat: S.sat, uTime: S.time });
    gl.bindVertexArray(empty);
    for (const n in photos) {
      const f = photos[n], big = n === 'proposal', on = big ? S.picture : S.photo[n] || 0;
      if (!part[big ? 'hall' : 'ext']?.on) continue;
      P.photo.set('tP', f.p || black).set('tD', f.d || black).set('uC', big ? V.add(f.c, [0, -0.012, 0]) : f.c).set('uH', f.h).set('uOn', f.p ? on : 0)
        .set('uFrom', big ? [0, f.c[2] - f.h[1] - 0.2, 3.4] : [f.c[0] - 0.62, f.c[2] - f.h[1], 2.45])
        .set('uAmp', big ? 0.30 : 0.42).set('uShade', big ? 0.15 : 0.75).set('uFog', big ? S.fogIn : S.fog);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  function drawSpear(S, C) {
    if (!spearMesh || S.spear.show <= 0) return;
    P.spear.use({ uVP: C.vp, uM: S.spear.m, uK: S.spear.len, uEye: C.eye, uGlow: S.spear.glow, uAmb: S.spear.amb, uTime: S.time, uClip: C.clip, uRise: S.spear.rise, uBand: S.spear.band });
    gl.bindVertexArray(spearMesh.vao);
    gl.drawElements(gl.TRIANGLES, spearMesh.n, gl.UNSIGNED_SHORT, 0);
  }

  function lights(S, C, mirror) {
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    P.glow.use({ uVP: C.vp, uRes: mirror ? [W >> 1, H >> 1] : [W, H], uPx: ((mirror ? H >> 1 : H) / 2) * C.proj[5], uTime: S.time, uClip: C.clip, uFront: S.front, uFar: S.town ? -99 : -12 });
    for (const which of ['ext', 'hall']) {
      const p = part[which];
      if (!p || !p.on) continue;
      gl.bindVertexArray(p.bulbs);
      P.glow.set('uWave', [S.wave[0], S.wave[1], S.wave[2], which === 'hall' ? 1 : 0]).set('uGain', which === 'hall' ? S.bulbsIn : S.bulbs);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, p.nb);
    }
    if (part.hall?.on && part.hall.glass && !mirror) {
      const g = part.hall.glass;
      P.glass.use({ uVP: C.vp, uEye: C.eye, uClip: C.clip, uWave: [S.wave[0], S.wave[1], S.wave[2], 1] });
      gl.bindVertexArray(g.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, g.n, gl.UNSIGNED_SHORT, 0, g.count);
    }
    S.wakes.forEach((w, i) => {
      P.wake.use({ uVP: C.vp, uM: I, uEye: C.eye, uClip: C.clip, uW: w.width, uTaper: 0.85, uCol: [1.6, 0.72, 0.20], uGain: w.gain, uTime: S.time, uCore: w.core ?? 0.5, uSeed: w.seed || 0 });
      gl.bindVertexArray(wakes[i].vao);
      gl.drawElements(gl.TRIANGLES, wakes[i].count, gl.UNSIGNED_SHORT, 0);
    });
    if (names && S.names > 0 && part.hall?.on) {
      gl.blendEquation(gl.MAX);
      P.names.use({ uVP: C.vp, uM: S.namesM, uEye: C.eye, uClip: C.clip, uW: S.nameWidth, uTaper: 0, uHead: S.names, uTime: S.time, uCol: [1.55, 0.74, 0.22], uGain: S.nameGain });
      gl.bindVertexArray(names.vao);
      gl.drawElements(gl.TRIANGLES, names.count, gl.UNSIGNED_SHORT, 0);
      gl.blendEquation(gl.FUNC_ADD);
    }
    for (const f of S.frames) {
      P.trace.use({ uVP: C.vp, uM: M.basis([1, 0, 0], [0, 1, 0], [0, 0, 1], [f.x, 0, 0]), uEye: C.eye, uClip: C.clip, uW: 0.075, uTaper: 0, uHead: f.head, uTime: S.time, uCol: [1.55, 0.74, 0.22], uGain: f.gain, uStay: f.stay });
      gl.bindVertexArray(outline.vao);
      gl.drawElements(gl.TRIANGLES, outline.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(empty);
    for (const f of S.flares) {
      const to = V.sub(C.eye, f.p), d = V.len(to), near = Math.min(0.3, d * 0.2) / d;            // a little towards the lens, clear of the spear itself
      P.flare.use({ uVP: C.vp, uP: V.mad(f.p, to, near), uR: V.mul(C.view.r, f.r), uU: V.mul(C.view.u, f.r), uTurn: [Math.cos(f.turn), Math.sin(f.turn)], uGain: f.gain, uRay: f.ray, uRing: f.ring || 0 });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (sp.length) {
      P.spark.use({ uVP: C.vp, uRes: [W, H] });
      gl.bindVertexArray(sparkVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sp.length);
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  function skyDome(S, C, flip) {
    const v = C.view, z = (a) => (flip ? [a[0], a[1], -a[2]] : a);
    P.sky.use({ uR: z(v.r), uU: z(v.u), uF: z(v.f), uTan: [1 / C.proj[0], 1 / C.proj[5]], uTime: S.time, uGlow: S.cityGlow, uMoonDir: S.moonDir, uArchDir: S.archDir, uArch: S.arch, uOff: C.off });
    gl.depthFunc(gl.LEQUAL);
    tri();
    gl.depthFunc(gl.LESS);
  }

  function pass(S, C, mirror) {
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND);
    surfaces('hall', S, C, mirror);
    surfaces('ext', S, C, mirror);
    windows(S, C);
    drawSpear(S, C);
    if (S.sky) skyDome(S, C, mirror);
    lights(S, C, mirror);
  }

  function draw(S, hidden) {
    if (gl.isContextLost()) return;
    const c = S.cam;
    // The canvas runs on under the browser's toolbar; the shot is framed for the part that always shows.
    // `shift` slides the picture on the film, like a view camera, so walls stay upright.
    const proj = M.persp(c.fov, W / (H * frame), 0.08, 420), off = 1 - frame + frame * (c.shift || 0);
    proj[5] *= frame; proj[9] = -off;
    const view = M.view(c.eye, c.look, c.roll || 0);
    const vp = M.mul(proj, view);
    for (const g in HINGE) {
      const a = (g === 'doorL' ? 1 : -1) * S.door, [hx, hy] = HINGE[g], co = Math.cos(a), si = Math.sin(a);
      doorM[g] = new Float32Array([co, si, 0, 0, -si, co, 0, 0, 0, 0, 1, 0, hx - co * hx + si * hy, hy - si * hx - co * hy, 0, 1]);
    }
    if (part.ext) part.ext.on = S.showExt;
    if (part.hall) part.hall.on = S.showHall;
    refill(S);

    if (S.mirror != null) {
      rt.refl.bind();
      const mv = M.mirrorZ(S.mirror);
      pass(S, { vp: M.mul(vp, mv), proj, view, off, eye: [c.eye[0], c.eye[1], 2 * S.mirror - c.eye[2]], clip: S.mirror + 0.015 }, true);
      rt.refl.resolve();
    }
    rt.main.bind();
    pass(S, { vp, proj, view, off, eye: c.eye, clip: -99 }, false);
    rt.main.resolve();

    if (hidden) return;

    // bloom + soft copy
    gl.disable(gl.DEPTH_TEST);
    let src = rt.main;
    rt.chain.forEach((t, i) => { t.bind(); P.down.use({ tS: src.tex, uT: [0.75 / src.w, 0.75 / src.h], uFirst: i ? 0 : 1 }); tri(); src = t; });
    if (S.blur > 0.001) for (const [to, from] of [[rt.mid, rt.chain[3]], [rt.soft, rt.mid]]) { to.bind(); P.up.use({ tS: from.tex, uT: [1 / from.w, 1 / from.h], uA: 1 }); tri(); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = rt.chain.length - 1; i > 0; i--) { const s = rt.chain[i], t = rt.chain[i - 1]; t.bind(); P.up.use({ tS: s.tex, uT: [1 / s.w, 1 / s.h], uA: 0.92 }); tri(); }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    P.final.use({
      tS: rt.main.tex, tB: rt.chain[0].tex, tF: rt.soft.tex, uRes: [W, H], uVan: [0.5, 0.5 + off / 2], uExp: S.exposure, uBloom: S.bloom, uBlur: S.blur, uSpeed: S.speed,
      uTime: S.time, uVig: S.vignette, uFade: S.fade, uSat: S.sat, uPan: S.pan,
    });
    tri();
  }

  // ── go ──
  const lost = new Promise((r) => canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); r(); }, { once: true }));
  const extBin = track(1100, bin('ext'));
  const first = Promise.all([
    extBin.then(upload).then((p) => { part.ext = p; }),
    lightmap('ext_lamps', 190), lightmap('ext_base', 70),
    surface('brick', 260), surface('rowlock', 70), surface('pavers', 260), surface('asphalt', 160), surface('sign', 30, false),
    loadSpear(),
  ]);
  const namesData = get(BASE + 'names.json', 'json');
  const ready = (async () => {
    await first;
    await Promise.all(PHOTOS.slice(0, 2).map(loadPhoto));
    Object.values(P).forEach((p) => p.ready());
    outline = drawOutline();
    resize();
  })();
  // everything past the doors comes in quietly while they're out on the street
  const hallReady = (async () => {
    await ready;
    for (const n of PHOTOS.slice(2)) await loadPhoto(n);
    const d = await bin('int');
    await nextFrame();
    const hall = await upload(d, nextFrame);
    hall.glass = wineGlasses(d.head.glasses);
    part.hall = hall;
    for (const f of [() => lightmap('int_lamps', 0), () => lightmap('int_base', 0), () => surface('timber', 0), () => surface('floor', 0), () => surface('ceil', 0), () => loadPhoto('proposal'), hangPrints]) { await f(); await nextFrame(); }
    worker.terminate();
  })();
  hallReady.catch(() => {});             // whoever is waiting on it hears about it; nobody else needs to

  return {
    gl, ready, hallReady, lost, photos, draw, resize, emit, stepSparks, namesData,
    // the spot `d` metres in front of the lens, under a point on the canvas (0…1 across, 0…1 down)
    point(x, y, c, d) {
      const v = M.view(c.eye, c.look, c.roll || 0), t = Math.tan(c.fov / 2), off = 1 - frame + frame * (c.shift || 0);
      return V.mad(V.mad(V.mad(c.eye, v.f, d), v.r, (x * 2 - 1) * t * d * W / (H * frame)), v.u, (1 - y * 2 - off) * t * d / frame);
    },
    // the two spots `d` metres round the window at `x`
    rim: (x, d) => outline.strokes.map(({ pts, s }) => { let i = 1; while (i < s.length - 1 && s[i] < d) i++; return V.add(V.mix(pts[i - 1], pts[i], G.clamp((d - s[i - 1]) / (s[i] - s[i - 1]))), [x, 0, 0]); }),
    // draw without showing it, so the first real frame of a new place doesn't hitch
    warm(S) { draw(S, true); },
    setNames(strokes) { const n = strokes.reduce((a, s) => a + s.pts.length + 2, 0); names = ribbon(n, gl.STATIC_DRAW); names.fill(strokes, true); },
    get aspect() { return W / (H * frame); },
    get frame() { return frame; },
    get size() { return [W, H]; },
    get quality() { return quality; },
    set quality(q) { quality = q; resize(); },
  };
}
