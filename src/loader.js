// Getting the world's files onto the phone, and unpacking them.

// phones drop requests; try again before giving up
export async function get(url, as, tries = 4) {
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

// Unpacks a world .bin. Layout is written by tools/pack.py: delta-coded columns, high bytes then low bytes.
// The worker below runs a copy of this, so it can't use anything from outside itself.
async function unpack(buf) {
  const start = new Uint8Array(buf, 0, 2);
  if (start[0] === 0x1f && start[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();     // some hosts already unzip it in transit
  const hl = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const b = new Uint8Array(buf, 4 + hl);
  const n = head.verts, m = head.idx;
  const out = new Uint8Array(n * 32), o16 = new Uint16Array(out.buffer), idx = new Uint32Array(m);
  const c16 = [0, 1, 2, 3, 6, 7, 8, 9], c8 = [8, 9, 10, 20, 21, 22, 24, 25, 26, 28, 29, 30];
  let p = 0;
  const lo = n * c16.length;
  for (const c of c16) {
    let v = 0;
    for (let i = 0, k = c; i < n; i++, p++, k += 16) { v = (v + (b[p] << 8) + b[p + lo]) & 0xffff; o16[k] = v; }
  }
  p = lo * 2;
  for (const c of c8) {
    let v = 0;
    for (let i = 0, k = c; i < n; i++, p++, k += 32) { v = (v + b[p]) & 255; out[k] = v; }
  }
  for (let i = 0, v = 0; i < m; i++) {
    const z = (b[p + i] << 16) | (b[p + m + i] << 8) | b[p + 2 * m + i];
    v += z & 1 ? -((z + 1) >> 1) : z >> 1;
    idx[i] = v;
  }
  return { head, verts: out.buffer, idx: idx.buffer };
}

// Unpacks off the main thread, so the walk never stutters; or on it, if the phone won't run a worker.
// The worker is made from the function above, not from a file of its own that could go missing.
export function unpacker() {
  const jobs = new Map();
  let worker = null, n = 0;
  const here = () => { worker = null; jobs.forEach(([ok, no, buf]) => unpack(buf).then(ok, no)); jobs.clear(); };
  try {
    worker = new Worker(URL.createObjectURL(new Blob([`${unpack}
onmessage = ({ data: [id, buf] }) => unpack(buf).then((d) => postMessage([id, d], [d.verts, d.idx]), (e) => postMessage([id, null, String(e)]));`], { type: 'text/javascript' })));
    worker.onerror = here;
    worker.onmessage = ({ data: [id, d, why] }) => { const [ok, no] = jobs.get(id); jobs.delete(id); if (d) ok(d); else no(new Error(why)); };
  } catch { /* unpack here */ }
  return {
    run: (buf) => (worker ? new Promise((ok, no) => { jobs.set(++n, [ok, no, buf]); worker.postMessage([n, buf]); }) : unpack(buf)),
    stop: () => worker?.terminate(),
  };
}
