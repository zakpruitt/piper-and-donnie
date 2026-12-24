(() => {
  const SITE = window.SITE || {};
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── Date text + countdown ─────────────────────────── */
  const when = SITE.date ? new Date(SITE.date) : null;
  const hasDate = when && !isNaN(when);
  $$('[data-date-long]').forEach((el) => {
    const inHero = el.classList.contains('hero-date');
    el.textContent = hasDate
      ? when.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
      : inHero ? '' : 'Date to be announced';
  });
  $$('[data-date-time]').forEach((el) => {
    el.textContent = hasDate ? when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
  });
  if (hasDate && when > Date.now()) {
    const box = $('#countdown');
    box.hidden = false;
    const tick = () => {
      let s = Math.max(0, Math.floor((when - Date.now()) / 1000));
      const parts = { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
      for (const k in parts) $(`[data-cd="${k}"]`, box).textContent = parts[k];
    };
    tick();
    setInterval(tick, 1000);
  }
  if (SITE.rsvpBy) {
    $('#rsvpBy').textContent = SITE.rsvpBy;
    $('#rsvpBy').hidden = false;
  }

  /* ── Intro: toss the snapshots, then open the page ─── */
  const intro = $('#intro');
  let introDone = false;
  const endIntro = () => {
    if (introDone) return;
    introDone = true;
    intro.classList.add('out');
    document.body.classList.remove('loading');
    document.body.classList.add('ready');
    startSlides();
    setTimeout(() => intro.remove(), 1200);
  };
  if (calm) {
    endIntro();
  } else {
    const cards = $$('.intro-card', intro);
    cards.forEach((c, i) => c.style.setProperty('--i', i));
    intro.addEventListener('click', endIntro);
    const play = () => {
      intro.classList.add('play');
      setTimeout(endIntro, cards.length * 300 + 1300);
    };
    // Start once the snapshots have loaded, or after a short wait on slow connections.
    const imgs = $$('img', intro);
    let waiting = imgs.filter((im) => !im.complete).length;
    let started = false;
    const go = () => { if (!started) { started = true; play(); } };
    if (!waiting) go();
    imgs.forEach((im) => im.addEventListener('load', () => { if (--waiting <= 0) go(); }));
    setTimeout(go, 1800);
  }

  /* ── Hero slideshow ────────────────────────────────── */
  const SLIDE_MS = 5000;
  function startSlides() {
    const slides = $$('#slides .slide');
    const dots = $('#dots');
    dots.style.setProperty('--slide-ms', SLIDE_MS + 'ms');
    dots.innerHTML = slides.map(() => '<i></i>').join('');
    const marks = $$('i', dots);
    let at = 0;
    const show = (n) => {
      const prev = slides[at];
      prev.classList.remove('active');
      prev.classList.add('leaving');
      setTimeout(() => prev.classList.remove('leaving'), 1700);
      at = n;
      slides[at].classList.add('active');
      marks.forEach((m, i) => {
        m.classList.toggle('seen', i < at);
        m.classList.remove('on');
      });
      void marks[at].offsetWidth; // restart the progress bar
      marks[at].classList.add('on');
    };
    marks[0].classList.add('on');
    if (!calm) setInterval(() => show((at + 1) % slides.length), SLIDE_MS);
  }

  /* ── Scroll reveals ────────────────────────────────── */
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) {
        e.target.classList.add('in');
        io.unobserve(e.target);
      }
    });
  }, { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
  $$('.reveal').forEach((el) => io.observe(el));

  /* ── Floating RSVP pill: after the hero, until the form */
  const pill = $('#pill');
  const seen = { hero: true, rsvp: false };
  const pillIO = new IntersectionObserver((entries) => {
    entries.forEach((e) => { seen[e.target.id === 'top' ? 'hero' : 'rsvp'] = e.isIntersecting; });
    pill.classList.toggle('show', !seen.hero && !seen.rsvp);
  }, { threshold: 0.05 });
  pillIO.observe($('#top'));
  pillIO.observe($('#rsvp'));

  /* ── Parallax on the proposal photo ────────────────── */
  const moment = $('#moment');
  const momentImg = $('img', moment);
  let queued = false;
  const parallax = () => {
    queued = false;
    const r = moment.getBoundingClientRect();
    const vh = innerHeight;
    if (r.bottom < 0 || r.top > vh) return;
    const p = (vh - r.top) / (vh + r.height); // 0 → 1 as it passes through
    momentImg.style.transform = `translateY(${(p - 0.5) * 16}%) scale(${1 + p * 0.06})`;
  };
  if (!calm) {
    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(parallax); } }, { passive: true });
    parallax();
  }

  /* ── Film strip ────────────────────────────────────── */
  const strip = $('#strip');
  const reel = [
    ['causeway-camera', '9 / 8'], ['cathedral', '3 / 4'], ['guinness', '4 / 3'], ['causeway-kiss', '4 / 3'],
    ['hot-chocolate', '4 / 3'], ['proposal', '4 / 5'], ['dublin', '4 / 3'], ['ring', '4 / 5'],
  ];
  strip.innerHTML = [...reel, ...reel]
    .map(([n, ar]) => `<img src="assets/${n}.jpg" alt="" loading="lazy" style="--ar:${ar}">`).join('');

  /* ── Tap a photo, get hearts ───────────────────────── */
  $$('.polaroid').forEach((p) => p.addEventListener('click', (e) => {
    const r = p.getBoundingClientRect();
    for (let i = 0; i < 7; i++) {
      const h = document.createElement('span');
      h.className = 'heart';
      h.textContent = '♥';
      h.style.left = e.clientX - r.left + 'px';
      h.style.top = e.clientY - r.top + 'px';
      h.style.setProperty('--dx', (Math.random() - 0.5) * 150 + 'px');
      h.style.setProperty('--dy', -50 - Math.random() * 110 + 'px');
      h.style.setProperty('--rot', (Math.random() - 0.5) * 70 + 'deg');
      h.style.setProperty('--s', 14 + Math.random() * 16 + 'px');
      p.appendChild(h);
      setTimeout(() => h.remove(), 1150);
    }
  }));

  /* ── Confetti ──────────────────────────────────────── */
  function confetti() {
    if (calm) return;
    const cv = $('#confetti');
    const ctx = cv.getContext('2d');
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const W = (cv.width = innerWidth * dpr);
    const H = (cv.height = innerHeight * dpr);
    const colors = ['#e3bd7c', '#f6f1e8', '#9a3f2c', '#b58a45', '#2f5d50'];
    const bits = Array.from({ length: 150 }, (_, i) => ({
      x: W * (i % 2 ? 0.1 : 0.9), y: H * 0.75,
      vx: (i % 2 ? 1 : -1) * (3 + Math.random() * 9) * dpr,
      vy: -(9 + Math.random() * 14) * dpr,
      w: (5 + Math.random() * 7) * dpr, h: (8 + Math.random() * 8) * dpr,
      a: Math.random() * 6.3, va: (Math.random() - 0.5) * 0.35,
      c: colors[i % colors.length],
    }));
    let frame = 0;
    (function draw() {
      ctx.clearRect(0, 0, W, H);
      bits.forEach((b) => {
        b.vy += 0.32 * dpr; b.vx *= 0.99; b.x += b.vx; b.y += b.vy; b.a += b.va;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.a);
        ctx.fillStyle = b.c;
        ctx.fillRect(-b.w / 2, -b.h / 2 * Math.cos(frame / 9 + b.a), b.w, b.h * Math.cos(frame / 9 + b.a));
        ctx.restore();
      });
      if (++frame < 260) requestAnimationFrame(draw);
      else ctx.clearRect(0, 0, W, H);
    })();
  }

  /* ── Password gate ─────────────────────────────────── */
  const gate = $('#gate');
  const wizard = $('#wizard');
  const pass = (SITE.passcode || '').trim().toLowerCase();
  let typedPass = '';
  const openForm = (instant) => {
    const swap = () => {
      gate.hidden = true;
      wizard.hidden = false;
      if (!instant) $('input', wizard).focus({ preventScroll: true });
    };
    if (instant) return swap();
    gate.classList.add('open');
    setTimeout(swap, 650);
  };
  let saved = '';
  try { saved = sessionStorage.getItem('rsvp-pass') || ''; } catch (_) {}
  if (!pass) openForm(true);
  else if (saved === pass) { typedPass = saved; openForm(true); }
  gate.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#pass').value.trim().toLowerCase();
    if (v === pass) {
      typedPass = v;
      try { sessionStorage.setItem('rsvp-pass', v); } catch (_) {}
      $('#gateErr').textContent = '';
      openForm(false);
    } else {
      $('#gateErr').textContent = v ? "That's not it. Check your invitation and try again." : 'Enter the password to continue.';
      gate.classList.remove('shake');
      void gate.offsetWidth;
      gate.classList.add('shake');
    }
  });

  /* ── RSVP steps ────────────────────────────────────── */
  const steps = $$('.step', wizard);
  const bars = $$('#progress li');
  const back = $('#back'), next = $('#next'), send = $('#send'), formErr = $('#formErr');
  let step = 0;
  $('#previewNote').hidden = !!SITE.endpoint;

  const goto = (n) => {
    step = n;
    steps.forEach((s, i) => s.classList.toggle('on', i === n));
    bars.forEach((b, i) => b.classList.toggle('on', i <= n));
    back.hidden = n === 0;
    next.hidden = n === steps.length - 1;
    send.hidden = !next.hidden;
    formErr.textContent = '';
    const top = $('.card').getBoundingClientRect().top;
    if (top < 0) scrollBy({ top: top - 16, behavior: calm ? 'auto' : 'smooth' });
  };
  const valid = () => {
    const fields = $$('input, textarea', steps[step]).filter((f) => f.type !== 'hidden');
    fields.forEach((f) => f.classList.remove('bad'));
    const bad = fields.find((f) => !f.checkValidity());
    if (!bad) return true;
    if (bad.type === 'radio') formErr.textContent = "Let us know if you're coming.";
    else {
      bad.classList.add('bad');
      formErr.textContent = bad.validity.valueMissing ? 'Please fill in the highlighted field.' : "That doesn't look quite right.";
      bad.focus();
    }
    return false;
  };
  next.addEventListener('click', () => valid() && goto(step + 1));
  back.addEventListener('click', () => goto(step - 1));
  wizard.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && step < steps.length - 1) {
      e.preventDefault();
      next.click();
    }
  });

  // Attending toggle + party size
  const coming = $('#comingFields');
  const out = $('#partyOut');
  const sizeField = wizard.elements.partySize;
  const guestWrap = $('#guestNamesWrap');
  const maxParty = SITE.maxParty || 8;
  $$('input[name="attending"]', wizard).forEach((r) => r.addEventListener('change', () => {
    coming.hidden = r.value !== 'yes';
    formErr.textContent = '';
  }));
  const setParty = (n) => {
    n = Math.min(maxParty, Math.max(1, n));
    sizeField.value = out.textContent = n;
    guestWrap.hidden = n < 2;
    out.classList.remove('bump');
    void out.offsetWidth;
    out.classList.add('bump');
  };
  $('#minus').addEventListener('click', () => setParty(+sizeField.value - 1));
  $('#plus').addEventListener('click', () => setParty(+sizeField.value + 1));

  /* ── Send ──────────────────────────────────────────── */
  async function deliver(data) {
    const url = SITE.endpoint;
    if (!url) {
      console.info('Preview mode, nothing was sent:', data);
      return new Promise((r) => setTimeout(r, 600));
    }
    if (url.includes('script.google.com')) {
      // text/plain keeps this a "simple" request, which Apps Script needs.
      const opts = { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(data) };
      let res;
      try {
        res = await fetch(url, opts);
      } catch (_) {
        await fetch(url, { ...opts, mode: 'no-cors' }); // still lands in the sheet
        return;
      }
      const reply = await res.json().catch(() => ({ ok: res.ok }));
      if (!reply.ok) throw new Error(reply.error || 'rejected');
      return;
    }
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
  }

  wizard.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!valid()) return;
    const data = Object.fromEntries(new FormData(wizard));
    if (data.website) return; // bots fill the hidden field
    delete data.website;
    const yes = data.attending === 'yes';
    if (!yes) { data.partySize = 0; data.guestNames = ''; data.dietary = ''; }
    data.passcode = typedPass;

    send.disabled = back.disabled = true;
    send.textContent = 'Sending…';
    try {
      await deliver(data);
    } catch (err) {
      console.error(err);
      formErr.textContent = "Hmm, that didn't go through. Give it another try in a moment.";
      send.disabled = back.disabled = false;
      send.textContent = 'Send RSVP';
      return;
    }
    const first = data.fullName.trim().split(/\s+/)[0];
    $('#doneTitle').textContent = yes ? `See you there, ${first}!` : `We'll miss you, ${first}`;
    $('#doneText').textContent = yes
      ? "You're on the list. Keep an eye on your mailbox, there's more coming your way."
      : "Thank you for letting us know. We'll raise a glass to you.";
    wizard.hidden = true;
    const done = $('#done');
    done.hidden = false;
    done.focus({ preventScroll: true });
    if (yes) confetti();
  });
})();
