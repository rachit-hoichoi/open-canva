/** Writes MP4 files: one H.264 picture track and, if there is sound, one AAC track. */
export interface Sample { data: Uint8Array<ArrayBuffer>; /** in the track's timescale */ pts: number; duration: number; key: boolean }
export interface VideoTrack { width: number; height: number; timescale: number; samples: Sample[]; avcC: Uint8Array; color?: { primaries: number; transfer: number; matrix: number; full: boolean } }
export interface AudioTrack {
  rate: number; channels: number; samples: Sample[]; config: Uint8Array; bitrate: number;
  /** Silence the encoder put before the first real sample, which players must skip. */
  delay?: number;
  /** Real samples after the delay; anything past them is padding. */
  length?: number;
}

type Part = Uint8Array | number[];
const u8 = (parts: Part[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const u16 = (v: number) => [(v >> 8) & 255, v & 255];
const u32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const box = (type: string, ...parts: Part[]) => { const body = u8(parts); return u8([u32(body.length + 8), text(type), body]); };
const full = (type: string, version: number, flags: number, ...parts: Part[]) => box(type, [version, 0, (flags >> 8) & 255, flags & 255], ...parts);
const zeros = (n: number) => new Array<number>(n).fill(0);
const table = (rows: number[][]) => {
  const out = new Uint8Array(4 + rows.reduce((n, r) => n + r.length * 4, 0)), v = new DataView(out.buffer);
  v.setUint32(0, rows.length);
  let at = 4;
  for (const r of rows) for (const n of r) { v.setUint32(at, n >>> 0); at += 4; }
  return out;
};
const MATRIX = [...u32(0x10000), ...zeros(12), ...u32(0x10000), ...zeros(12), ...u32(0x40000000)];
const MOVIE = 1000;

/** Equal neighbours folded together: [count, value]. */
const runs = (values: number[]) => {
  const out: number[][] = [];
  for (const v of values) { const last = out[out.length - 1]; if (last && last[1] === v) last[0]++; else out.push([1, v]); }
  return out;
};

interface Prepared { samples: Sample[]; timescale: number; chunks: { samples: Sample[]; time: number; offset: number }[]; seconds: number; dts: number[]; skip: number }

function prepare(samples: Sample[], timescale: number, skip = 0, length?: number): Prepared {
  // Samples arrive in decoding order; the pictures' own times may not be sorted.
  const dts = samples.map((s) => s.pts).sort((a, b) => a - b);
  const chunks: Prepared["chunks"] = [];
  let until = -1;
  samples.forEach((s, i) => {
    const t = dts[i] / timescale;
    if (t >= until) { chunks.push({ samples: [], time: t, offset: 0 }); until = t + 1; }
    chunks[chunks.length - 1].samples.push(s);
  });
  const end = samples.reduce((n, s) => Math.max(n, s.pts + s.duration), 0);
  return { samples, timescale, chunks, seconds: Math.min(length ?? Infinity, end - skip) / timescale, dts, skip };
}

function trak(id: number, p: Prepared, kind: "video" | "audio", size: { w: number; h: number }, entry: Uint8Array): Uint8Array {
  const total = p.samples.reduce((n, s) => Math.max(n, s.pts + s.duration), 0), movie = Math.round(p.seconds * MOVIE);
  const steps = p.dts.map((d, i) => (i + 1 < p.dts.length ? p.dts[i + 1] : total) - d);
  const offsets = p.samples.map((s, i) => s.pts - p.dts[i]);
  const perChunk: number[][] = [];
  p.chunks.forEach((c, i) => {
    const last = perChunk[perChunk.length - 1];
    if (!last || last[1] !== c.samples.length) perChunk.push([i + 1, c.samples.length, 1]);
  });
  const keys = p.samples.flatMap((s, i) => (s.key ? [[i + 1]] : []));
  const sizes = new Uint8Array(8 + p.samples.length * 4), sv = new DataView(sizes.buffer);
  sv.setUint32(4, p.samples.length);
  p.samples.forEach((s, i) => sv.setUint32(8 + i * 4, s.data.length));
  return box("trak",
    full("tkhd", 0, 3, zeros(8), u32(id), zeros(4), u32(movie), zeros(8), zeros(4), u16(kind === "audio" ? 0x100 : 0), zeros(2), MATRIX, u32(size.w * 65536), u32(size.h * 65536)),
    ...(p.skip ? [box("edts", full("elst", 0, 0, u32(1), u32(movie), u32(p.skip), u32(0x10000)))] : []),
    box("mdia",
      full("mdhd", 0, 0, zeros(8), u32(p.timescale), u32(total), u16(0x55c4), zeros(2)),
      full("hdlr", 0, 0, zeros(4), text(kind === "video" ? "vide" : "soun"), zeros(12), text(kind === "video" ? "Video\0" : "Sound\0")),
      box("minf",
        kind === "video" ? full("vmhd", 0, 1, zeros(8)) : full("smhd", 0, 0, zeros(4)),
        box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1))),
        box("stbl",
          full("stsd", 0, 0, u32(1), entry),
          full("stts", 0, 0, table(runs(steps))),
          ...(offsets.some((o) => o !== 0) ? [full("ctts", 1, 0, table(runs(offsets)))] : []),
          ...(kind === "video" ? [full("stss", 0, 0, table(keys))] : []),
          full("stsc", 0, 0, table(perChunk)),
          full("stsz", 0, 0, sizes),
          full("stco", 0, 0, table(p.chunks.map((c) => [c.offset])))))));
}

function avc1(v: VideoTrack): Uint8Array {
  const c = v.color;
  return box("avc1", zeros(6), u16(1), zeros(16), u16(v.width), u16(v.height), u32(0x480000), u32(0x480000), zeros(4), u16(1), zeros(32), u16(24), [0xff, 0xff],
    box("avcC", v.avcC),
    ...(c ? [box("colr", text("nclx"), u16(c.primaries), u16(c.transfer), u16(c.matrix), [c.full ? 0x80 : 0])] : []));
}

function mp4a(a: AudioTrack): Uint8Array {
  const specific = [5, a.config.length, ...a.config];
  const decoder = [0x40, 0x15, 0, 0, 0, ...u32(a.bitrate), ...u32(a.bitrate), ...specific];
  const es = [...u16(1), 0, 4, decoder.length, ...decoder, 6, 1, 2];
  return box("mp4a", zeros(6), u16(1), zeros(8), u16(a.channels), u16(16), zeros(4), u32(a.rate * 65536), full("esds", 0, 0, [3, es.length, ...es]));
}

/** The index goes first, so the file starts playing before it has all arrived. */
export function writeMp4(video: VideoTrack, audio?: AudioTrack): Blob {
  const v = prepare(video.samples, video.timescale);
  const a = audio?.samples.length ? prepare(audio.samples, audio.rate, audio.delay, audio.length) : null;
  const order = [...v.chunks, ...(a?.chunks ?? [])].sort((x, y) => x.time - y.time);
  const ftyp = box("ftyp", text("isom"), u32(0x200), text("isomiso2avc1mp41"));
  const moov = () => box("moov",
    full("mvhd", 0, 0, zeros(8), u32(MOVIE), u32(Math.round(Math.max(v.seconds, a?.seconds ?? 0) * MOVIE)), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(a ? 3 : 2)),
    trak(1, v, "video", { w: video.width, h: video.height }, avc1(video)),
    ...(a && audio ? [trak(2, a, "audio", { w: 0, h: 0 }, mp4a(audio))] : []));
  // Its length does not depend on the offsets inside it, so measure, then fill in.
  let at = ftyp.length + moov().length + 8;
  for (const c of order) { c.offset = at; for (const s of c.samples) at += s.data.length; }
  const index = moov(), size = at - ftyp.length - index.length;
  return new Blob([ftyp, index, new Uint8Array([...u32(size), ...text("mdat")]), ...order.flatMap((c) => c.samples.map((s) => s.data))], { type: "video/mp4" });
}
