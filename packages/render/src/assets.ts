/**
 * Pictures and footage by the string a design stores for them: a data URL, a
 * blob or https address, or `asset:<id>` for files kept in the browser.
 */
type Resolver = (id: string) => Promise<Blob | null>;
let resolve: Resolver = async () => null;
export const setAssetResolver = (r: Resolver) => { resolve = r; };

const KEEP = 300;
const blobs = new Map<string, Promise<Blob | null>>();

async function fetchBlob(src: string): Promise<Blob | null> {
  if (src.startsWith("asset:")) return resolve(src.slice(6));
  const r = await fetch(src);
  if (!r.ok) return null;
  return r.blob();
}

/** Workers cannot decode SVG, so vector pictures are turned into pixels here. */
async function rasterise(svg: Blob): Promise<Blob | null> {
  const url = URL.createObjectURL(svg);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 512, h = img.naturalHeight || 512;
    const k = Math.min(8, 2048 / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob(res, "image/png"));
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}

/** null when it cannot be had; the renderer draws a grey box in its place. */
export function loadBlob(src: string): Promise<Blob | null> {
  let hit = blobs.get(src);
  if (hit) { blobs.delete(src); blobs.set(src, hit); return hit; }
  hit = fetchBlob(src).catch(() => null)
    .then((b) => (b && /svg/.test(b.type) && typeof document !== "undefined" ? rasterise(b) : b))
    .then((b) => { if (!b) blobs.delete(src); return b; });
  blobs.set(src, hit);
  if (blobs.size > KEEP) blobs.delete(blobs.keys().next().value!);
  return hit;
}

const urls = new Map<string, Promise<string | null>>();
/** An address the page itself can show, for sources it cannot load directly. */
export function playableUrl(src: string): Promise<string | null> {
  if (!src.startsWith("asset:")) return Promise.resolve(src);
  let hit = urls.get(src);
  if (!hit) {
    hit = fetchBlob(src).then((b) => (b ? URL.createObjectURL(b) : null)).catch(() => null)
      .then((u) => { if (!u) urls.delete(src); return u; });
    urls.set(src, hit);
  }
  return hit;
}

/** Short stand-ins, so a megabyte data URL is not copied into every job. */
const ids = new Map<string, string>();
export function sourceId(src: string): string {
  let id = ids.get(src);
  if (!id) { id = `s${ids.size.toString(36)}`; ids.set(src, id); }
  return id;
}

/** Decoded pictures, least recently used out first, held to a pixel budget. */
export class PictureCache {
  #map = new Map<string, Promise<ImageBitmap | null>>();
  #size = new Map<string, number>();
  #budget: number;
  constructor(megapixels: number) { this.#budget = megapixels * 1e6; }

  get(id: string, blob: Blob): Promise<ImageBitmap | null> {
    let hit = this.#map.get(id);
    if (hit) { this.#map.delete(id); this.#map.set(id, hit); return hit; }
    hit = createImageBitmap(blob).then((b) => { this.#size.set(id, b.width * b.height); return b; }).catch(() => null);
    this.#map.set(id, hit);
    return hit;
  }

  /** Called between jobs, when nothing is being drawn from the cache. */
  trim(keep: Set<string>) {
    let total = [...this.#size.values()].reduce((n, v) => n + v, 0);
    for (const id of [...this.#map.keys()]) {
      if (total <= this.#budget) break;
      if (keep.has(id)) continue;
      const p = this.#map.get(id)!;
      this.#map.delete(id);
      total -= this.#size.get(id) ?? 0;
      this.#size.delete(id);
      void p.then((b) => b?.close());
    }
  }
}
