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

  /* ── Arrival ───────────────────────────────────────
     1. On a timer: the spear flies in, the black splits along it, the logo settles.
     2. On scroll (the page then scrolls itself): street → door → inside. */
  const SLIDE_MS = 5000;
  const wrap = $('#slides');
  const slides = $$('.slide', wrap);
  const arrival = $('#arrival');
  const ready = () => document.body.classList.add('ready');
  const jump = (y) => scrollTo({ top: y, behavior: 'instant' });

  if (calm || location.hash) {
    document.body.classList.add('no-arrival');
    ready();
  } else {
    history.scrollRestoration = 'manual';
    jump(0);
    const clamp = (v) => Math.min(1, Math.max(0, v));
    const seg = (p, from, to) => clamp((p - from) / (to - from));
    const smooth = (t) => t * t * (3 - 2 * t);
    const [s1, s2, s3] = $$('.shot', arrival);
    const mark = $('.mark', arrival), dim = $('.dim', arrival), invite = $('.invite', arrival), skip = $('#skip');
    let queued = false;

    const render = () => {
      queued = false;
      const span = arrival.offsetHeight - innerHeight;
      if (scrollY > span + innerHeight) return;
      const p = clamp(scrollY / span);

      mark.style.setProperty('--mo', 1 - seg(p, 0, 0.1));
      mark.style.setProperty('--ms', 1 + seg(p, 0, 0.12) * 0.5);

      // Zooms are exponential so the push-in feels like a steady walk forward.
      s1.style.transform = `scale(${1.04 * Math.pow(2.8, seg(p, 0, 0.4))})`;
      s1.style.opacity = 1 - seg(p, 0.28, 0.4);
      s2.style.transform = `scale(${Math.pow(9, seg(p, 0.26, 0.76))})`;
      s2.style.opacity = seg(p, 0.28, 0.4) * (1 - seg(p, 0.64, 0.76));
      s3.style.transform = `scale(${1.6 - 0.6 * smooth(seg(p, 0.62, 1))})`;
      s3.style.opacity = seg(p, 0.64, 0.76);

      dim.style.opacity = 0.62 - 0.52 * seg(p, 0, 0.12) + 0.6 * seg(p, 0.74, 0.92);
      const t = smooth(seg(p, 0.78, 0.92));
      invite.style.opacity = t;
      invite.style.transform = `translateY(${(1 - t) * 24}px)`;
      skip.style.opacity = 1 - seg(p, 0.9, 1);
    };
    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(render); } }, { passive: true });
    addEventListener('resize', render);
    render();

    // The page scrolls itself to the hero; any touch, wheel or key hands control back.
    let auto = 0;
    const stop = () => { cancelAnimationFrame(auto); auto = 0; };
    ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach((ev) => addEventListener(ev, stop, { passive: true }));
    const glide = (ms) => {
      const from = scrollY, to = arrival.offsetHeight, t0 = performance.now();
      const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
      const step = (now) => {
        const t = clamp((now - t0) / ms);
        jump(from + (to - from) * ease(t));
        auto = t < 1 ? requestAnimationFrame(step) : 0;
      };
      auto = requestAnimationFrame(step);
    };

    const timers = [];
    const play = () => {
      arrival.classList.add('go');
      timers.push(setTimeout(() => arrival.classList.add('open'), 1100));
      timers.push(setTimeout(() => { if (scrollY < 4) glide(6000); }, 2700));
    };
    skip.addEventListener('click', () => {
      timers.forEach(clearTimeout);
      stop();
      arrival.classList.add('go', 'open');
      jump(arrival.offsetHeight);
    });

    // Begin once the first shot and the spear have loaded, or after a short wait.
    const need = [s1, $('.spear', arrival)];
    let waiting = need.filter((im) => !im.complete).length;
    let started = false;
    const go = () => { if (!started) { started = true; play(); } };
    if (!waiting) go();
    need.forEach((im) => im.addEventListener('load', () => { if (--waiting <= 0) go(); }));
    setTimeout(go, 2000);

    // The names rise when the hero comes into view.
    const heroIO = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) { ready(); heroIO.disconnect(); }
    }, { threshold: 0.4 });
    heroIO.observe($('#top'));
  }
  startSlides();

  /* ── Hero slideshow ────────────────────────────────── */
  function startSlides() {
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
  }, { threshold: 0.15, rootMargin: '0px 0px -5% 0px' });
  $$('.reveal, .tile').forEach((el) => io.observe(el));

  /* ── Floating RSVP pill: from the end of the hero until the form ── */
  const pill = $('#pill');
  let heroPast = false, formBelow = true;
  const pillIO = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.target.id === 'top') heroPast = !e.isIntersecting && e.boundingClientRect.top < 0;
      else formBelow = !e.isIntersecting && e.boundingClientRect.top > 0;
    });
    pill.classList.toggle('show', heroPast && formBelow);
  }, { threshold: 0.05 });
  pillIO.observe($('#top'));
  pillIO.observe($('#rsvp'));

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
      $('#gateErr').textContent = v ? 'Incorrect password.' : 'Enter the password.';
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
    if (bad.type === 'radio') formErr.textContent = 'Choose accepts or declines.';
    else {
      bad.classList.add('bad');
      formErr.textContent = bad.validity.valueMissing ? 'This field is required.' : 'Check this field.';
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
      formErr.textContent = "Couldn't send. Please try again.";
      send.disabled = back.disabled = false;
      send.textContent = 'Send RSVP';
      return;
    }
    const first = data.fullName.trim().split(/\s+/)[0];
    $('#doneTitle').textContent = `Thank you, ${first}`;
    $('#doneText').textContent = yes
      ? 'Your RSVP is in. See you there.'
      : "Your RSVP is in. We'll miss you.";
    wizard.hidden = true;
    const done = $('#done');
    done.hidden = false;
    done.focus({ preventScroll: true });
    if (yes) confetti();
  });
})();
