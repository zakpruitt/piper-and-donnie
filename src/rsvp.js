// The RSVP form: three short steps, then sent to whatever js/config.js points at.
import { settings } from './loader.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export function setupRsvp({ SITE, passcode, onStep = () => {}, onDone = () => {} }) {
  const wizard = $('#wizard'), card = $('#card'), steps = $$('.step', wizard), bars = $$('#progress li');
  const back = $('#back'), next = $('#next'), send = $('#send'), err = $('#formErr');
  let step = 0;
  $('#previewNote').hidden = !!SITE.endpoint;

  const go = (n) => {
    step = n;
    steps.forEach((s, i) => s.classList.toggle('on', i === n));
    bars.forEach((b, i) => b.classList.toggle('on', i <= n));
    back.hidden = n === 0;
    next.hidden = n === steps.length - 1;
    send.hidden = !next.hidden;
    err.textContent = '';
    onStep(card);
  };
  const valid = () => {
    const fields = $$('input, textarea', steps[step]).filter((f) => f.type !== 'hidden');
    fields.forEach((f) => f.classList.remove('bad'));
    const bad = fields.find((f) => !f.checkValidity());
    if (!bad) return true;
    if (bad.type === 'radio') err.textContent = 'Choose accepts or declines.';
    else {
      bad.classList.add('bad');
      err.textContent = bad.validity.valueMissing ? 'This field is required.' : 'Check this field.';
      bad.focus();
    }
    return false;
  };
  next.addEventListener('click', () => valid() && go(step + 1));
  back.addEventListener('click', () => go(step - 1));
  wizard.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && step < steps.length - 1) { e.preventDefault(); next.click(); }
  });

  // attending, and how many
  const coming = $('#comingFields'), out = $('#partyOut'), size = wizard.elements.partySize, guests = $('#guestNamesWrap');
  $$('input[name="attending"]', wizard).forEach((r) => r.addEventListener('change', () => { coming.hidden = r.value !== 'yes'; err.textContent = ''; }));
  const setParty = (n) => {
    n = Math.min(SITE.maxParty || 8, Math.max(1, n));
    size.value = out.textContent = n;
    guests.hidden = n < 2;
  };
  $('#minus').addEventListener('click', () => setParty(+size.value - 1));
  $('#plus').addEventListener('click', () => setParty(+size.value + 1));

  async function deliver(data) {
    const url = (await settings()).endpoint;                    // never says it's in when the settings didn't load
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
      } catch {
        await fetch(url, { ...opts, mode: 'no-cors' });        // still lands in the sheet
        return;
      }
      const reply = await res.json().catch(() => ({ ok: res.ok }));
      if (!reply.ok) throw new Error(reply.error || 'rejected');
      return;
    }
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
  }

  wizard.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!valid()) return;
    const data = Object.fromEntries(new FormData(wizard));
    if (data.website) return;                                   // bots fill the hidden field
    delete data.website;
    const yes = data.attending === 'yes';
    if (!yes) { data.partySize = 0; data.guestNames = ''; data.dietary = ''; }
    data.passcode = passcode();

    send.disabled = back.disabled = true;
    send.textContent = 'Sending…';
    try {
      await deliver(data);
    } catch (x) {
      console.error(x);
      err.textContent = "Couldn't send. Please try again.";
      send.disabled = back.disabled = false;
      send.textContent = 'Send RSVP';
      return;
    }
    $('#doneTitle').textContent = `Thank you, ${data.fullName.trim().split(/\s+/)[0]}`;
    $('#doneText').textContent = yes ? 'Your RSVP is in. See you there.' : "Your RSVP is in. We'll miss you.";
    wizard.hidden = true;
    const done = $('#done');
    done.hidden = false;
    onDone(yes);
    done.focus({ preventScroll: true });
  });
}
