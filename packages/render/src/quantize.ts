/** Colour reduction and LZW for GIF. Pure functions over bytes. */

interface Box { from: number; to: number; count: number; axis: number; span: number }

/** Median cut over a 5-bit histogram, then a nearest-entry table for lookups. */
export function quantize(px: Uint8ClampedArray, w: number, h: number): { palette: Uint8Array; index: Uint8Array } {
  const count = new Uint32Array(32768), sum = [new Float64Array(32768), new Float64Array(32768), new Float64Array(32768)];
  for (let i = 0; i < px.length; i += 4) {
    const k = ((px[i] >> 3) << 10) | ((px[i + 1] >> 3) << 5) | (px[i + 2] >> 3);
    count[k]++; sum[0][k] += px[i]; sum[1][k] += px[i + 1]; sum[2][k] += px[i + 2];
  }
  const used: number[] = [];
  for (let k = 0; k < 32768; k++) if (count[k]) used.push(k);
  const ch = (k: number, a: number) => (k >> (10 - a * 5)) & 31;
  const measureBox = (from: number, to: number): Box => {
    let n = 0, axis = 0, span = -1;
    for (let a = 0; a < 3; a++) {
      let lo = 31, hi = 0;
      for (let i = from; i < to; i++) { const v = ch(used[i], a); if (v < lo) lo = v; if (v > hi) hi = v; }
      if (hi - lo > span) { span = hi - lo; axis = a; }
    }
    for (let i = from; i < to; i++) n += count[used[i]];
    return { from, to, count: n, axis, span };
  };
  const boxes: Box[] = [measureBox(0, used.length)];
  while (boxes.length < 256) {
    let best = -1, score = 0;
    boxes.forEach((b, i) => {
      const s = b.to - b.from > 1 ? b.span * b.span * Math.sqrt(b.count) : 0;
      if (s > score) { score = s; best = i; }
    });
    if (best < 0) break;
    const b = boxes[best];
    const part = used.slice(b.from, b.to).sort((p, q) => ch(p, b.axis) - ch(q, b.axis));
    for (let i = 0; i < part.length; i++) used[b.from + i] = part[i];
    let half = 0, cut = b.from + 1;
    for (let i = b.from; i < b.to - 1; i++) { half += count[used[i]]; cut = i + 1; if (half >= b.count / 2) break; }
    boxes.splice(best, 1, measureBox(b.from, cut), measureBox(cut, b.to));
  }
  const palette = new Uint8Array(768);
  boxes.forEach((b, i) => {
    const t = [0, 0, 0];
    for (let j = b.from; j < b.to; j++) for (let a = 0; a < 3; a++) t[a] += sum[a][used[j]];
    for (let a = 0; a < 3; a++) palette[i * 3 + a] = Math.round(t[a] / Math.max(1, b.count));
  });

  const near = new Int16Array(32768).fill(-1);
  const find = (k: number) => {
    const r = ch(k, 0) * 8 + 4, g = ch(k, 1) * 8 + 4, b = ch(k, 2) * 8 + 4;
    let best = 0, d = Infinity;
    for (let i = 0; i < boxes.length; i++) {
      const dr = palette[i * 3] - r, dg = palette[i * 3 + 1] - g, db = palette[i * 3 + 2] - b;
      const e = dr * dr * 2 + dg * dg * 4 + db * db;
      if (e < d) { d = e; best = i; }
    }
    return (near[k] = best);
  };
  // Only pictures with more shades than the table holds need dithering.
  const dither = used.length > 256 ? 10 : 0;
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const index = new Uint8Array(w * h);
  for (let y = 0, i = 0, o = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4, o++) {
      const d = dither ? (bayer[(y & 3) * 4 + (x & 3)] / 16 - 0.47) * dither : 0;
      const q = (v: number) => (v + d < 0 ? 0 : v + d > 255 ? 31 : (v + d) >> 3);
      const k = (q(px[i]) << 10) | (q(px[i + 1]) << 5) | q(px[i + 2]);
      index[o] = near[k] < 0 ? find(k) : near[k];
    }
  }
  return { palette, index };
}

/** GIF's LZW at 8 bits, already split into its 255-byte blocks. */
export function lzw(index: Uint8Array): Uint8Array<ArrayBuffer> {
  let out = new Uint8Array(index.length + (index.length >> 3) + 1024), n = 1; // [0] is the first block's length
  let block = 0, acc = 0, bits = 0;
  const byte = (b: number) => {
    if (n + 2 >= out.length) { const g = new Uint8Array(out.length * 2); g.set(out); out = g; }
    out[n++] = b;
    if (n - block === 256) { out[block] = 255; block = n++; }
  };
  const CLEAR = 256, END = 257;
  let size = 9, next = 258;
  const emit = (c: number) => { acc |= c << bits; bits += size; while (bits >= 8) { byte(acc & 255); acc >>>= 8; bits -= 8; } };
  const keys = new Int32Array(8192), vals = new Int16Array(8192);
  keys.fill(-1);
  emit(CLEAR);
  let prev = index[0];
  for (let i = 1; i < index.length; i++) {
    const c = index[i], key = (prev << 8) | c;
    let s = (Math.imul(key, 0x9e3779b1) >>> 19) & 8191;
    while (keys[s] !== -1 && keys[s] !== key) s = (s + 1) & 8191;
    if (keys[s] === key) { prev = vals[s]; continue; }
    emit(prev);
    if (next < 4096) {
      keys[s] = key; vals[s] = next;
      if (next === 1 << size) size++;
      next++;
    } else {
      emit(CLEAR);
      keys.fill(-1); size = 9; next = 258;
    }
    prev = c;
  }
  emit(prev);
  // The reader widens its codes here even though no entry follows.
  if (next < 4096 && next === 1 << size) size++;
  emit(END);
  if (bits > 0) byte(acc & 255);
  const len = n - block - 1;
  out[block] = len;
  if (len > 0) out[n++] = 0;
  return out.slice(0, n);
}
