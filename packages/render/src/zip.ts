/** Just enough ZIP for a folder of pictures and for PowerPoint files. */
export interface ZipEntry { name: string; data: Uint8Array | string | Blob }

let table: Uint32Array | null = null;
export function crc32(bytes: Uint8Array, seed = 0): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[i] = c >>> 0;
    }
  }
  let c = ~seed;
  for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

export async function pump(data: Uint8Array | Blob, stream: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  const input = data instanceof Blob ? data : new Blob([data as Uint8Array<ArrayBuffer>]);
  return new Uint8Array(await new Response(input.stream().pipeThrough(stream as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());
}

const SQUASHED = /\.(png|jpe?g|gif|mp4|webp|zip)$/i;

export async function zip(entries: ZipEntry[], type = "application/zip"): Promise<Blob> {
  const parts: BlobPart[] = [], central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = new TextEncoder().encode(e.name);
    const raw = typeof e.data === "string" ? new TextEncoder().encode(e.data) : e.data instanceof Blob ? new Uint8Array(await e.data.arrayBuffer()) : e.data;
    const deflate = !SQUASHED.test(e.name) && raw.length > 64;
    const body = deflate ? await pump(raw, new CompressionStream("deflate-raw")) : raw;
    const head = new Uint8Array(46 + name.length), v = new DataView(head.buffer);
    v.setUint32(0, 0x02014b50, true);
    v.setUint16(4, 20, true); v.setUint16(6, 20, true);
    v.setUint16(8, 0x0800, true); // names are UTF-8
    v.setUint16(10, deflate ? 8 : 0, true);
    v.setUint16(14, 0x21, true); // 1 January 1980
    v.setUint32(16, crc32(raw), true);
    v.setUint32(20, body.length, true); v.setUint32(24, raw.length, true);
    v.setUint16(28, name.length, true);
    v.setUint32(42, offset, true);
    head.set(name, 46);
    central.push(head);
    const local = new Uint8Array(30 + name.length), l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    local.set(head.subarray(6, 32), 4); // version to extra length: same layout
    l.setUint16(28, 0, true);
    local.set(name, 30);
    parts.push(local, body as Uint8Array<ArrayBuffer>);
    offset += local.length + body.length;
  }
  const size = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22), v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, central.length, true); v.setUint16(10, central.length, true);
  v.setUint32(12, size, true); v.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type });
}

/** `limit` stops a small file from unpacking into gigabytes. */
export async function unzip(file: Blob, limit = 512 * 1024 * 1024): Promise<Map<string, () => Promise<Uint8Array<ArrayBuffer>>>> {
  const buf = new Uint8Array(await file.arrayBuffer()), v = new DataView(buf.buffer);
  let end = buf.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("This file is not a valid ZIP archive");
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true), total = 0;
  const out = new Map<string, () => Promise<Uint8Array<ArrayBuffer>>>();
  for (let i = 0; i < count; i++) {
    if (v.getUint32(at, true) !== 0x02014b50) throw new Error("This file is damaged");
    const method = v.getUint16(at + 10, true), packed = v.getUint32(at + 20, true), full = v.getUint32(at + 24, true);
    const nameLen = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(buf.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    total += full;
    if (total > limit) throw new Error("This file is too large to open");
    out.set(name, async () => {
      const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const body = buf.slice(from, from + packed);
      return method === 0 ? body : pump(body, new DecompressionStream("deflate-raw"));
    });
  }
  return out;
}
