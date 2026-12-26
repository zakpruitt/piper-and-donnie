// Ties the page to the world: loading, the walk, the password, scrolling and touch.
import { createWorld, PHOTOS } from './world.js';
import { createJourney, OUT_END, IN_END, LOCK, WRITE, WIN_S, DOORS, FREE } from './journey.js';
import { setupRsvp } from './rsvp.js';
import { V, clamp, mix, smooth } from './gl.js';

const SITE = window.SITE || {};
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const html = document.documentElement, canvas = $('#world'), boot = $('#boot'), street = $('#street'), gate = $('#gate'), pass = $('#pass'), inside = $('#inside'), veil = $('#veil'), probe = $('#safe');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches;
const safeH = () => probe.offsetHeight || innerHeight;            // height that shows even with the browser's toolbar out
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);
const buzz = (ms) => { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ms); };

/* ── Dates ─────────────────────────────────────────── */
const when = SITE.date ? new Date(SITE.date) : null, hasDate = when && !isNaN(when);
$$('[data-date-long]').forEach((el) => {
  el.textContent = hasDate ? when.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : el.classList.contains('hero-date') ? '' : 'Date to be announced';
});
$$('[data-date-time]').forEach((el) => { el.textContent = hasDate ? when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : ''; });
if (hasDate && when > Date.now()) {
  const box = $('#countdown');
  box.hidden = false;
  const tick = () => {
    const n = Math.max(0, Math.floor((when - Date.now()) / 1000));
    const parts = { d: Math.floor(n / 86400), h: Math.floor((n % 86400) / 3600), m: Math.floor((n % 3600) / 60), s: n % 60 };
    for (const k in parts) $(`[data-cd="${k}"]`, box).textContent = parts[k];
  };
  tick();
  setInterval(tick, 1000);
}
if (SITE.rsvpBy) { $('#rsvpBy').textContent = SITE.rsvpBy; $('#rsvpBy').hidden = false; }

/* ── State ─────────────────────────────────────────── */
let world = null, journey = null, S = null, flat = false;
let stage = 'boot';                    // boot → street → hall
let s = 0, u = 0, q = 0, clock = 0;    // seconds down the street, seconds since the password, page scroll, wall clock
let rolling = false, rate = 0, fling = 0, hurry = false, rush = false, hallIn = false, manual = false;
let sent = false, clear = 0, cheer = 0;  // RSVP is in: the room comes into focus, and the fountains go if they're coming
let grip = null;                       // finger or mouse button held on the street
const look = [0, 0], aim = [0, 0], tilt = [0, 0];

/* ── Password ──────────────────────────────────────── */
const code = (SITE.passcode || '').trim().toLowerCase();
let typed = '';
try { typed = localStorage.getItem('rsvp-pass') || ''; } catch { /* private mode */ }
const known = () => !code || typed === code;

gate.addEventListener('submit', (e) => {
  e.preventDefault();
  const v = pass.value.trim().toLowerCase();
  if (v !== code) {
    $('#gateErr').textContent = v ? 'Incorrect password.' : 'Enter the password.';
    gate.classList.remove('shake');
    void gate.offsetWidth;
    gate.classList.add('shake');
    pass.focus();
    return;
  }
  typed = v;
  try { localStorage.setItem('rsvp-pass', v); } catch { /* private mode */ }
  $('#gateErr').textContent = '';
  enter();
});

/* ── Moving between the two halves ─────────────────── */
function toStreet() {
  stage = 'street';
  s = calm ? OUT_END : 0; rate = fling = 0; hurry = false;
  html.classList.remove('at-hall', 'open', 'named', 'gate-on');
  html.classList.add('at-street');
  html.classList.toggle('known', known());
  scrollTo(0, 0);
}
async function enter() {
  if (stage === 'hall') return;
  pass.blur();
  if (calm || flat) { veil.classList.add('on'); await wait(320); }
  stage = 'hall';
  u = calm ? IN_END : 0; q = 0; rush = false;
  html.classList.remove('at-street', 'gate-on');
  html.classList.add('at-hall');
  inside.focus({ preventScroll: true });
  scrollTo(0, 0);
  if (calm || flat) { html.classList.add('open', 'named'); await wait(60); veil.classList.remove('on'); }
  buzz(20);
}
$('#skip').addEventListener('click', () => { if (stage === 'street') hurry = true; });
$('#again').addEventListener('click', async () => {
  veil.classList.add('on');
  await wait(420);
  toStreet();
  await wait(200);
  veil.classList.remove('on');
});

/* ── Street: runs by itself; drag or scroll to steer it, hold to stop ── */
street.addEventListener('pointerdown', (e) => {
  if (stage !== 'street' || e.target.closest('form, button')) return;
  if (document.activeElement === pass) return pass.blur();
  grip = { x: e.clientX, y: e.clientY, v: 0, t: performance.now(), hold: s > LOCK + 0.6 ? safeH() * 0.24 : 0 };      // at the doors it takes a real swipe to walk back
  try { street.setPointerCapture(e.pointerId); } catch { /* fine */ }
});
street.addEventListener('pointermove', (e) => {
  if (!grip) return;
  const now = performance.now(), dt = Math.max(8, now - grip.t) / 1000;
  let dy = grip.y - e.clientY;
  if (grip.hold > 0) { grip.hold += Math.min(0, dy) + Math.max(0, dy) * 0.5; dy = 0; }
  const ds = (dy / safeH()) * 5.5;
  s = clamp(s + ds, 0, OUT_END);
  grip.v = mix(grip.v, ds / dt, 0.4);
  aim[0] = clamp(aim[0] - ((e.clientX - grip.x) / innerWidth) * 2.4, -1, 1);
  grip.x = e.clientX; grip.y = e.clientY; grip.t = now;
});
const letGo = () => { if (grip) { fling = performance.now() - grip.t < 90 ? clamp(grip.v, -7, 7) : 0; grip = null; } };
['pointerup', 'pointercancel', 'lostpointercapture'].forEach((n) => street.addEventListener(n, letGo));
addEventListener('wheel', (e) => {
  if (stage === 'street') fling = clamp(fling + e.deltaY * 0.012, -7, 7);
  else if (stage === 'hall' && !html.classList.contains('open')) rush = true;
}, { passive: true });
addEventListener('touchmove', (e) => { if (!html.classList.contains('open') && e.cancelable) e.preventDefault(); }, { passive: false });   // older iPhones scroll anyway
addEventListener('pointerdown', () => { if (stage === 'hall' && !html.classList.contains('open') && u > 0.4) rush = true; });
addEventListener('keydown', (e) => {
  if (stage !== 'street' || e.target.closest?.('input, button')) return;
  if (e.key === 'Escape') hurry = true;
  else if (['ArrowDown', 'ArrowRight', ' ', 'PageDown'].includes(e.key)) fling = 5;
  else if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(e.key)) fling = -5;
});

/* ── Looking around, and the sparkler ──────────────── */
const trail = [];
function sparkle(x, y) {
  if (!S || calm || flat || (stage === 'hall' ? u < IN_END - 1 || (q > 0.5 && q < 1.8) : s < LOCK + 0.6)) return;
  const d = stage === 'hall' && q < 1 ? 2.4 : 6;
  const p = world.point(x / innerWidth, y / canvas.clientHeight, S.cam, d), last = trail[0];
  const step = last ? V.len(V.sub(p, last.p)) / d : 0;
  if (last && step < 0.004) return;
  trail.unshift({ p, d, t: clock });
  if (trail.length > 48) trail.pop();
  for (let i = 0; i < Math.min(12, 3 + step * 60); i++) {
    const w = last ? V.mix(p, last.p, Math.random()) : p;
    const a = rand(0, 6.283), v = d * rand(0.05, 0.34);
    world.emit(w, [Math.cos(a) * v, rand(-0.12, 0.12) * d, Math.sin(a) * v + 0.05 * d], { life: rand(0.18, 0.75), size: rand(0.0018, 0.0038) * d, drag: 2.6, grav: 0.5 * d, col: [9, 5.2, 2.1] });
  }
}
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  aim[0] = (e.clientX / innerWidth) * 2 - 1;
  aim[1] = 1 - (e.clientY / innerHeight) * 2;
  if (!e.target.closest?.('.card, form')) sparkle(e.clientX, e.clientY);
});
['touchstart', 'touchmove'].forEach((n) => addEventListener(n, (e) => { if (!e.target.closest?.('.card, form, a, button')) sparkle(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true }));
let level = null;
addEventListener('deviceorientation', (e) => {                    // Android; iPhones would have to ask first, so they don't
  if (e.gamma == null) return;
  level = level ? [mix(level[0], e.gamma, 0.01), mix(level[1], e.beta, 0.01)] : [e.gamma, e.beta];
  tilt[0] = clamp((e.gamma - level[0]) / 22, -1, 1); tilt[1] = clamp((e.beta - level[1]) / 22, -1, 1);
});

/* ── Sparks ────────────────────────────────────────── */
// home on its brackets: the last of the dust drifts down past the sign
function settle() {
  buzz(12);
  for (let i = 0; i < 90; i++) world.emit([rand(-2.1, 2.1), rand(-0.5, -0.3), 8.42 + rand(-0.06, 0.06)], [rand(-0.25, 0.25), rand(-0.5, 0), rand(-0.5, 0.35)], { life: rand(0.8, 2.4), size: rand(0.010, 0.022), drag: 1.1, grav: 0.35, col: [6, 3.7, 1.4], twinkle: rand(8, 20) });
}
// gold dust: it streams off the spear, and a handful goes to each picture as the spear lights it
const puff = (r) => [rand(-r, r), rand(-r, r), rand(-r, r)];
let nose = null;
function shed(f, dt, perSecond) {
  const { a, b } = f.spear, far = clamp(V.len(V.sub(a, f.cam.eye)) / 2.5, 1, 6) ** 0.6, v = nose ? V.mul(V.sub(a, nose), 1 / Math.max(dt, 0.004)) : [0, 0, 0], drift = 0.22 * Math.min(1, 9 / (V.len(v) || 1));
  nose = a;
  drip(dt, perSecond, () => world.emit(V.add(V.mix(a, b, Math.random() ** 1.6), puff(0.03 * far)), V.add(V.mul(v, drift), puff(0.20 * far)),
    { life: rand(0.6, 1.8), size: rand(0.0035, 0.0085) * far, col: [6, 3.7, 1.4], drag: 1.5, grav: -0.10, twinkle: rand(9, 24) }));
}
function light(f, dt, photo, p) {
  const { c } = world.photos[photo];
  drip(dt, 170, () => {
    // out to wherever the light is about to be, spreading from the corner it came in at
    const r = p * 2.6 + rand(0.2, 1.3), way = rand(0, 1.57), x = r * Math.cos(way) - 0.62, z = r * Math.sin(way) - 1.0;
    if (x > 0.68 || z > 0.95) return;
    const from = V.add(V.mix(f.spear.a, f.spear.b, rand(0, 0.12)), puff(0.05)), drag = rand(1.8, 3.6);
    world.emit(from, V.add(V.mul(V.sub([c[0] + x, rand(-0.30, -0.10), c[2] + z], from), drag), puff(0.3)), { life: rand(0.7, 1.9), size: rand(0.004, 0.009), col: [7, 4.2, 1.6], drag, grav: -0.05, twinkle: rand(10, 26) });
  });
}
let owed = 0;
const drip = (dt, perSecond, fn) => { owed += dt * perSecond; for (; owed >= 1; owed--) fn(); };
const fountain = (x, y, h) => world.emit([x + rand(-0.03, 0.03), y, 0.22], [rand(-0.6, 0.6), rand(-0.4, 0.4), h * rand(0.72, 1)], { life: rand(0.65, 1.25), size: rand(0.004, 0.008), drag: 0.7, grav: 6.5, floor: 0.2, col: [8, 4.8, 2.0] });

/* ── Every frame ───────────────────────────────────── */
function walk(dt) {
  const was = s;
  rate += ((grip || !rolling ? 0 : hurry ? 10 : 1) - rate) * (1 - Math.exp(-dt * (hurry ? 4 : 7)));
  s = clamp(s + dt * (rate + fling), 0, OUT_END);
  fling *= Math.exp(-dt * 5);
  const past = s > WIN_S[5] - 0.9;                                 // Skip runs ahead to here; the climb and the landing play as they are
  if (past) hurry = false;
  if (past !== html.classList.contains('past')) html.classList.toggle('past', past);
  if (was < LOCK && s >= LOCK) settle();
  const on = s > LOCK + 0.4;
  if (on !== html.classList.contains('gate-on')) {
    html.classList.toggle('gate-on', on);
    if (on && !touch && !known()) pass.focus({ preventScroll: true });
    if (!on) pass.blur();
  }
  if (s >= OUT_END && known() && !grip) enter();
  const f = journey.outside(s, look, clock, rate + fling);
  if (s > 2.4 && s < LOCK) shed(f, dt, s > WIN_S[5] + 0.4 ? 260 : 120); else nose = null;
  if (s > was) journey.A.kindle.forEach((k, i) => { if (s > k && s < k + 0.55) light(f, dt, PHOTOS[i], (s - k) / 0.85); });
  return f;
}
function hall(dt) {
  u += dt * (!hallIn ? clamp((0.14 - u) * 9) : rush ? 4.5 : 1);                      // the spear stirs but stays put while the room is still loading
  if (u > FREE && !html.classList.contains('open')) html.classList.add('open');
  if (u > WRITE[1] - 0.3 && !html.classList.contains('named')) html.classList.add('named');
  const goal = html.classList.contains('open') ? scrolled() : 0;
  q += (goal - q) * (1 - Math.exp(-dt * 10));
  arrive(smooth(q, 1.76, 1.95));
  const f = journey.inside(u, q, look, clock), A = journey.A;
  if (u > 0.05 && u < WRITE[0] - 0.15) shed(f, dt, hallIn ? 330 : 90);
  if (f.nib) drip(dt, 130, () => world.emit(f.nib, [rand(-0.4, 0.4), rand(-0.5, 0.15), rand(-0.25, 0.8)], { life: rand(0.45, 1.2), size: rand(0.003, 0.006), grav: 2.8, floor: 0.2 }));
  const x = Math.min(2.3, 0.80 * A.name.d * A.th);
  if (u > WRITE[1] + 0.1 && u < WRITE[1] + 1.7 && q < 0.3) drip(dt, 360, () => fountain(Math.random() < 0.5 ? -x : x, A.name.y, 6.2));
  if (sent) {
    clear = Math.min(1, clear + dt / 1.1);
    const k = smooth(clear) * smooth(q, 0.35, 0.95) * (1 - smooth(q, 1.06, 1.35));
    f.blur *= 1 - k; f.exposure *= 1 + 0.75 * k;
  }
  if (cheer > 0) {
    cheer -= dt;
    if (q > 0.5 && q < 1.4) drip(dt, 420, () => fountain((Math.random() < 0.5 ? -1 : 1) * Math.min(1.7, 4.6 * A.th), 12.4 + 5.2, 7));
  }
  return f;
}
let arrived = 0;                                                    // when and where wait until the sky is behind them
function arrive(k) { if (Math.abs(k - arrived) > 0.01 || (k !== arrived && k % 1 === 0)) { arrived = k; $('#venue').style.setProperty('--arrived', k.toFixed(2)); } }
function scrolled() {
  const h = safeH(), y = scrollY;
  return clamp(y / Math.max(1, $('#rsvp').offsetTop - h * 0.05)) + clamp((y + h - $('#venue').offsetTop) / (h * 0.96));
}

let last = 0, skipped = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000;
  last = now;
  if (flat || document.hidden || raw <= 0) return;
  // behind the form everything is out of focus, so a third of the frames is plenty
  if (stage === 'hall' && !sent && q > 0.96 && q < 1.04 && skipped < 2) { skipped++; return; }
  const dt = Math.min(raw * (skipped + 1), 0.05);
  clock += dt;
  for (const i of [0, 1]) {
    const sway = touch ? 0.35 * Math.sin(clock * (0.45 + i * 0.17)) : 0;
    look[i] += (clamp(aim[i] + tilt[i] + sway, -1.2, 1.2) - look[i]) * (1 - Math.exp(-dt * 3.5));
    if (touch && !grip) aim[i] *= Math.exp(-dt * 1.5);
  }
  if (!manual) S = stage === 'hall' ? hall(dt) : walk(dt);
  else S = manual();
  while (trail.length && clock - trail[trail.length - 1].t > 0.42) trail.pop();
  if (trail.length > 2) S.wakes.push({ pts: trail.map((t) => t.p), s: trail.map((t) => Math.max(0, 1 - (clock - t.t) / 0.42)), width: 0.017 * trail[0].d, gain: 1.7 });
  world.stepSparks(dt);
  world.draw(S);
  if (!skipped) tune(raw);
  skipped = 0;
}

// Drop resolution on phones that can't keep up; put it back if that turns out not to be the reason.
const pace = { avg: 1 / 60, n: 0, before: 0, done: false };
function tune(raw) {
  if (pace.done || raw > 0.25 || !rolling) return;
  pace.avg = mix(pace.avg, raw, 0.06);
  if (++pace.n < 50) return;
  pace.n = 0;
  if (pace.before && pace.avg > pace.before * 0.9) { world.quality /= 0.8; pace.done = true; return; }
  pace.before = 0;
  if (pace.avg > 1 / 45) {
    if (world.quality < 0.55) { pace.done = true; return; }
    pace.before = pace.avg;
    world.quality *= 0.8;
  }
}

/* ── Screen size and the on-screen keyboard ────────── */
let shape = '';
function fit() {
  const now = [innerWidth, safeH(), canvas.clientHeight].join();
  if (!world || now === shape) return;
  shape = now;
  world.resize(true);
  journey.layout(world.aspect);
}
let later;
addEventListener('resize', () => { clearTimeout(later); later = setTimeout(fit, 120); });
const vv = window.visualViewport;
const keys = () => street.style.setProperty('--keys', Math.max(0, Math.round(safeH() - vv.offsetTop - vv.height)) + 'px');
if (vv) { vv.addEventListener('resize', keys); vv.addEventListener('scroll', keys); }

/* ── Without WebGL: stills of the same two places ──── */
function goFlat(why) {
  if (flat) return;
  if (why) console.warn('Showing stills instead of the live scene.', why);
  flat = true;
  html.classList.add('flat', 'live');
  if (stage === 'boot') toStreet();
  if (stage === 'street') html.classList.add('gate-on');
  else html.classList.add('open', 'named');
  if (stage === 'street' && known()) wait(1600).then(enter);
}

// the first frames are slow while the phone warms up; wait for a few good ones in a row
async function steady() {
  const end = performance.now() + 1500;
  for (let last = performance.now(), good = 0; good < 5 && last < end;) {
    await new Promise(requestAnimationFrame);
    const now = performance.now();
    good = now - last < 40 ? good + 1 : 0;
    last = now;
  }
}

/* ── Go ────────────────────────────────────────────── */
setupRsvp({
  passcode: () => typed,
  onStep(card) {
    const top = card.getBoundingClientRect().top;
    if (top < 0 || top > innerHeight * 0.6) scrollBy({ top: top - 20, behavior: calm ? 'auto' : 'smooth' });
  },
  onDone(yes) {
    sent = true;
    if (yes && !calm && !flat) cheer = 6;
    $('#rsvp').classList.add('sent');
    scrollTo({ top: $('#rsvp').offsetTop, behavior: calm ? 'auto' : 'smooth' });
  },
});

(async () => {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  boot.style.setProperty('--w', (mix(0.40, 0.74, clamp((1.05 - innerWidth / safeH()) / 0.55)) * 100).toFixed(2) + 'vw');
  world = await createWorld(canvas, { mobile: touch || innerWidth < 760, safe: safeH, onProgress: (p) => boot.style.setProperty('--p', p.toFixed(3)) });
  if (!world) return goFlat('no WebGL2');
  world.lost.then(() => goFlat('context lost'));
  journey = createJourney(world);
  await world.ready;
  journey.setNames(await world.namesData);
  fit();
  world.hallReady.then(() => {
    world.warm(journey.inside(3.2, 0, look, clock));                // compile the room's draw calls before the doors need them
    hallIn = true;
  }).catch(goFlat);
  html.classList.add('warm');                                       // paint every panel once while the loading screen still covers it
  await wait(140);
  html.classList.remove('warm');
  toStreet();
  requestAnimationFrame(frame);
  await steady();
  html.classList.add('live');
  await wait(calm ? 0 : 350);
  rolling = true;
})().catch(goFlat);

if (location.hash === '#dbg') {
  window.__dbg = {
    get state() { return { stage, s, u, q, rate, hallIn, quality: world?.quality, size: world?.size, fps: 1 / pace.avg, flat }; },
    street: (at) => { stage = 'street'; manual = () => journey.outside(at, look, clock, 0); html.classList.toggle('gate-on', at > LOCK + 0.4); },
    hall: (at) => { if (stage !== 'hall') enter(); u = at; manual = () => { q = html.classList.contains('open') ? scrolled() : 0; return journey.inside(at, q, look, clock); }; html.classList.toggle('open', at > FREE); html.classList.toggle('named', at > WRITE[1] - 0.3); },
    at: { LOCK, OUT_END, WRITE, IN_END, WIN_S, DOORS, FREE }, play: () => { manual = false; }, seek: (at) => { s = at; }, get world() { return world; }, get S() { return S; },
  };
}
