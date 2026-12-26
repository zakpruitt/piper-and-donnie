// Just enough WebGL2 and maths for this site. z is up, metres everywhere.

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const seg = (x, a, b) => clamp((x - a) / (b - a));
export const smooth = (x, a = 0, b = 1) => { const t = seg(x, a, b); return t * t * (3 - 2 * t); };
export const ease = {
  in: (t) => t * t * t,
  out: (t) => 1 - (1 - t) ** 3,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outExpo: (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  outBack: (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2,
};

export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  mad: (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  mix: (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)],
};

// column-major 4x4
export const M = {
  id: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  persp(fovy, asp, n, f) {
    const t = 1 / Math.tan(fovy / 2);
    return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
  },
  basis: (x, y, z, p) => new Float32Array([...x, 0, ...y, 0, ...z, 0, ...p, 1]),
  view(eye, look, roll = 0) {
    const f = V.norm(V.sub(look, eye));
    let r = V.norm(V.cross(f, [0, 0, 1]));
    let u = V.cross(r, f);
    if (roll) { const c = Math.cos(roll), s = Math.sin(roll); [r, u] = [V.mad(V.mul(r, c), u, s), V.mad(V.mul(u, c), r, -s)]; }
    return Object.assign(new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -V.dot(r, eye), -V.dot(u, eye), V.dot(f, eye), 1]), { r, u, f });
  },
  mirrorZ: (h) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 2 * h, 1]),
};

// Smooth curve through [time, value] keys: monotone cubic, so nothing overshoots.
export function curve(keys) {
  const n = keys.length, dims = Array.isArray(keys[0][1]) ? keys[0][1].length : 0;
  const one = (get) => {
    const m = new Float64Array(n), d = new Float64Array(n);
    for (let i = 0; i < n - 1; i++) d[i] = (get(i + 1) - get(i)) / (keys[i + 1][0] - keys[i][0]);
    m[0] = keys[0][2] ?? d[0]; m[n - 1] = keys[n - 1][2] ?? d[n - 2];
    for (let i = 1; i < n - 1; i++) {
      if (keys[i][2] != null) m[i] = keys[i][2];
      else if (d[i - 1] * d[i] <= 0) m[i] = 0;
      else { const h0 = keys[i][0] - keys[i - 1][0], h1 = keys[i + 1][0] - keys[i][0], a = 2 * h1 + h0, b = h1 + 2 * h0; m[i] = (a + b) / (a / d[i - 1] + b / d[i]); }
    }
    return (t) => {
      if (t <= keys[0][0]) return get(0);
      if (t >= keys[n - 1][0]) return get(n - 1);
      let i = 0;
      while (t > keys[i + 1][0]) i++;
      const h = keys[i + 1][0] - keys[i][0], x = (t - keys[i][0]) / h, x2 = x * x, x3 = x2 * x;
      return (2 * x3 - 3 * x2 + 1) * get(i) + (x3 - 2 * x2 + x) * h * m[i] + (3 * x2 - 2 * x3) * get(i + 1) + (x3 - x2) * h * m[i + 1];
    };
  };
  if (!dims) return one((i) => keys[i][1]);
  const f = Array.from({ length: dims }, (_, k) => one((i) => keys[i][1][k]));
  return (t) => f.map((g) => g(t));
}

export function context(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) return null;
  gl.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  gl.grazing = gl.aniso ? Math.min(6, gl.getParameter(gl.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 1;
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  // Some phones promise a format and then can't draw to it, so try each one for real, best first.
  const full = gl.getExtension('EXT_color_buffer_float'), half = gl.getExtension('EXT_color_buffer_half_float');
  const formats = [...(full ? [gl.R11F_G11F_B10F] : []), ...(full || half ? [gl.RGBA16F] : []), gl.RGBA8];
  for (const f of formats) for (const n of [4, 0]) { gl.colour = f; gl.smoothing = n; if (works(gl)) return gl; }
  return null;
}
function works(gl) {
  const hdr = gl.colour !== gl.RGBA8, want = hdr ? 3 : 1;
  while (gl.getError()) if (gl.isContextLost()) return false;
  const t = target(gl, 8, 8, { samples: gl.smoothing, depth: true, mips: true });
  t.bind();
  let ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  if (ok) {
    gl.clearColor(want, want / 4, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    t.resolve();
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    const px = hdr ? new Float32Array(4) : new Uint8Array(4);
    gl.readPixels(4, 4, 1, 1, gl.RGBA, hdr ? gl.FLOAT : gl.UNSIGNED_BYTE, px);
    ok = !gl.getError() && Math.abs(px[0] / (hdr ? 1 : 255) - want) < 0.05 && Math.abs(px[1] / (hdr ? 1 : 255) - want / 4) < 0.05;
  }
  t.free();
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  while (gl.getError()) if (gl.isContextLost()) return false;
  return ok;
}

export function program(gl, vs, fs, name = '') {
  const mk = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;\n' + src);
    gl.compileShader(s);
    return s;
  };
  const p = gl.createProgram(), a = mk(gl.VERTEX_SHADER, vs), b = mk(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, a); gl.attachShader(p, b);
  gl.linkProgram(p);
  const u = {};
  const prog = {
    p,
    // compile errors are only fetched here, so shaders can build in parallel
    ready() {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
        throw new Error(`${name}: ${gl.getShaderInfoLog(a) || ''} ${gl.getShaderInfoLog(b) || ''} ${gl.getProgramInfoLog(p) || ''}`);
      }
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      let unit = 0;
      gl.useProgram(p);
      for (let i = 0; i < n; i++) {
        const { name: k, type } = gl.getActiveUniform(p, i), loc = gl.getUniformLocation(p, k), key = k.replace('[0]', '');
        if (type === gl.SAMPLER_2D) { const at = unit++; gl.uniform1i(loc, at); u[key] = (t) => { gl.activeTexture(gl.TEXTURE0 + at); gl.bindTexture(gl.TEXTURE_2D, t); }; }
        else if (type === gl.FLOAT) u[key] = (v) => gl.uniform1f(loc, v);
        else if (type === gl.FLOAT_VEC2) u[key] = (v) => gl.uniform2fv(loc, v);
        else if (type === gl.FLOAT_VEC3) u[key] = (v) => gl.uniform3fv(loc, v);
        else if (type === gl.FLOAT_VEC4) u[key] = (v) => gl.uniform4fv(loc, v);
        else if (type === gl.FLOAT_MAT4) u[key] = (v) => gl.uniformMatrix4fv(loc, false, v);
        else u[key] = (v) => gl.uniform1i(loc, v);
      }
    },
    use(vals) {
      gl.useProgram(p);
      for (const k in vals) if (u[k]) u[k](vals[k]);
      return prog;
    },
    set(k, v) { if (u[k]) u[k](v); return prog; },
  };
  return prog;
}

export function texture(gl, src, { srgb = false, repeat = false, mips = false, w, h } = {}) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  const f = srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8;
  if (src) gl.texImage2D(gl.TEXTURE_2D, 0, f, gl.RGBA, gl.UNSIGNED_BYTE, src);
  else gl.texImage2D(gl.TEXTURE_2D, 0, f, w || 1, h || 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, w ? null : new Uint8Array([0, 0, 0, 255]));
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  if (mips) {
    gl.generateMipmap(gl.TEXTURE_2D);
    if (gl.aniso) gl.texParameterf(gl.TEXTURE_2D, gl.aniso.TEXTURE_MAX_ANISOTROPY_EXT, gl.grazing);
  }
  return t;
}

// Colour target; HDR when the device can, plain 8-bit when it can't.
export function target(gl, w, h, { samples = 0, depth = false, mips = false } = {}) {
  const hdr = gl.colour;
  const t = { w, h, fb: gl.createFramebuffer(), tex: gl.createTexture() };
  gl.bindTexture(gl.TEXTURE_2D, t.tex);
  t.levels = mips ? Math.min(5, 1 + Math.floor(Math.log2(Math.min(w, h)))) : 1;
  gl.texStorage2D(gl.TEXTURE_2D, t.levels, hdr, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
  const rbs = [];
  if (samples || depth) {
    const s = samples ? Math.min(samples, gl.getInternalformatParameter(gl.RENDERBUFFER, hdr, gl.SAMPLES)?.[0] ?? 0) : 0;
    if (s > 1) {
      t.ms = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.ms);
      const c = gl.createRenderbuffer(); rbs.push(c);
      gl.bindRenderbuffer(gl.RENDERBUFFER, c);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, hdr, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    }
    const d = gl.createRenderbuffer(); rbs.push(d);
    gl.bindRenderbuffer(gl.RENDERBUFFER, d);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s > 1 ? s : 0, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
  }
  t.bind = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, t.ms || t.fb); gl.viewport(0, 0, w, h); };
  t.resolve = () => {
    if (t.ms) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.ms);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.fb);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.ms);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    }
    if (mips) { gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.generateMipmap(gl.TEXTURE_2D); }
  };
  t.free = () => { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); if (t.ms) gl.deleteFramebuffer(t.ms); rbs.forEach((r) => gl.deleteRenderbuffer(r)); };
  return t;
}

export function buffer(gl, data, kind = gl.ARRAY_BUFFER, usage = gl.STATIC_DRAW) {
  const b = gl.createBuffer();
  gl.bindBuffer(kind, b);
  gl.bufferData(kind, data, usage);
  return b;
}
