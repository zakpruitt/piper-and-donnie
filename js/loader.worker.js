// Fetches and unpacks a world .bin off the main thread, so the walk never stutters.
// Layout is written by tools/pack.py: delta-coded columns, high bytes then low bytes.
async function get(url) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return await r.arrayBuffer();
    } catch (e) {
      if (i >= 4) throw e;
      await new Promise((ok) => setTimeout(ok, 300 * i * i));
    }
  }
}

onmessage = async ({ data: { url, zip } }) => {
  try {
    let buf;
    if (zip && self.DecompressionStream) {
      const head = new Uint8Array(await get(url + '.gz'));
      // some hosts already unzip .gz in transit
      buf = head[0] === 0x1f && head[1] === 0x8b
        ? await new Response(new Blob([head]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
        : head.buffer;
    } else {
      buf = await get(url);
    }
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
    postMessage({ url, head, verts: out.buffer, idx: idx.buffer }, [out.buffer, idx.buffer]);
  } catch (e) {
    postMessage({ url, error: String(e) });
  }
};
