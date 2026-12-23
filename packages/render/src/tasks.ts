import { peaksFromSamples, toCmyk } from "@open-canva/core";
import type { Mat, Op } from "@open-canva/core";
import { PictureCache } from "./assets.ts";
import { cutout } from "./cutout.ts";
import { installFaces, type FaceSpec } from "./fonts.ts";
import { context2d, makeCanvas, paintOps, type Ctx2D, type Drawable } from "./paint.ts";
import { lzw, quantize } from "./quantize.ts";
import { pump } from "./zip.ts";

/** One picture to draw, with everything it needs inside it. */
export interface PaintJob {
  ops: Op[];
  /** output pixels */
  width: number;
  height: number;
  /** page units to output pixels */
  m: Mat;
  /** laid under the page; JPEG and video have no transparency */
  matte?: string;
  pictures: { id: string; blob: Blob }[];
  /** the current frame of each video on the page, by element id */
  frames?: { id: string; bitmap: ImageBitmap }[];
  faces: FaceSpec[];
}

export type Task =
  | { kind: "file"; job: PaintJob; type: "image/png" | "image/jpeg" | "image/webp"; quality?: number }
  | { kind: "bitmap"; job: PaintJob }
  | { kind: "gif"; job: PaintJob; delay: number }
  | { kind: "cmyk"; job: PaintJob }
  | { kind: "peaks"; channels: Float32Array[]; sampleRate: number }
  | { kind: "cutout"; picture: Blob; tolerance: number };

export interface TaskResults {
  file: Blob;
  bitmap: ImageBitmap;
  gif: Uint8Array<ArrayBuffer>;
  cmyk: Uint8Array<ArrayBuffer>;
  peaks: number[];
  cutout: Blob;
}
export type ResultOf<T extends Task> = TaskResults[T["kind"]];

/** 24 MP is about 96 MB decoded; there are up to six workers. */
const cache = new PictureCache(24);
const canvases = new Map<string, { canvas: OffscreenCanvas | HTMLCanvasElement; ctx: Ctx2D }>();

/** One canvas per use and size: a fresh one for every frame is slow and hungry. */
function surface(w: number, h: number, readback: boolean) {
  const key = readback ? "read" : "draw";
  let s = canvases.get(key);
  if (!s || s.canvas.width !== w || s.canvas.height !== h) {
    const canvas = makeCanvas(w, h);
    s = { canvas, ctx: context2d(canvas, readback ? { willReadFrequently: true } : undefined) };
    canvases.set(key, s);
  }
  return s;
}

async function paint(job: PaintJob, readback = false) {
  if (job.faces.length && typeof document === "undefined") {
    await installFaces((self as unknown as { fonts: FontFaceSet }).fonts, job.faces);
  }
  const found = new Map<string, Drawable>();
  await Promise.all(job.pictures.map(async (p) => { const b = await cache.get(p.id, p.blob); if (b) found.set(p.id, b); }));
  for (const f of job.frames ?? []) found.set(`video:${f.id}`, f.bitmap);
  const s = surface(Math.max(1, Math.round(job.width)), Math.max(1, Math.round(job.height)), readback);
  const { ctx, canvas } = s;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (job.matte) { ctx.fillStyle = job.matte; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.setTransform(...job.m);
  paintOps(ctx, job.ops, (src, video) => (video && found.get(`video:${video}`)) || found.get(src));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const f of job.frames ?? []) f.bitmap.close();
  cache.trim(new Set(job.pictures.map((p) => p.id)));
  return s;
}

async function toBlob(c: OffscreenCanvas | HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  if ("convertToBlob" in c) return c.convertToBlob({ type, quality });
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not encode the image"))), type, quality));
}

const u16 = (v: number) => [v & 255, (v >> 8) & 255];

/** Runs in a worker, or on the page where workers cannot be had. */
export async function runTask(t: Task): Promise<unknown> {
  switch (t.kind) {
    case "file": return toBlob((await paint(t.job)).canvas, t.type, t.quality);
    case "bitmap": {
      const { canvas } = await paint(t.job);
      return "transferToImageBitmap" in canvas ? canvas.transferToImageBitmap() : createImageBitmap(canvas);
    }
    case "gif": {
      const { canvas, ctx } = await paint(t.job, true);
      const { width: w, height: h } = canvas;
      const { palette, index } = quantize(ctx.getImageData(0, 0, w, h).data, w, h);
      const data = lzw(index), delay = Math.max(2, Math.round(t.delay * 100));
      const head = [0x21, 0xf9, 4, 4, ...u16(delay), 0, 0, 0x2c, 0, 0, 0, 0, ...u16(w), ...u16(h), 0x87];
      const out = new Uint8Array(head.length + 768 + 1 + data.length);
      out.set(head); out.set(palette, head.length); out[head.length + 768] = 8; out.set(data, head.length + 769);
      return out;
    }
    case "cmyk": {
      const { canvas, ctx } = await paint(t.job, true);
      const { width: w, height: h } = canvas;
      const px = ctx.getImageData(0, 0, w, h).data, out = new Uint8Array(w * h * 4);
      let last = -1, c = [0, 0, 0, 0];
      for (let i = 0; i < px.length; i += 4) {
        const k = (px[i] << 16) | (px[i + 1] << 8) | px[i + 2];
        if (k !== last) { c = toCmyk(px[i], px[i + 1], px[i + 2]).map((v) => Math.round(v * 255)); last = k; }
        out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = c[3];
      }
      return pump(out, new CompressionStream("deflate"));
    }
    case "peaks": return peaksFromSamples(t.channels, t.sampleRate);
    case "cutout": return cutout(t.picture, t.tolerance);
  }
}

/** Buffers handed over rather than copied on the way back. */
export function transferable(result: unknown): Transferable[] {
  if (result instanceof Uint8Array) return [result.buffer as ArrayBuffer];
  if (typeof ImageBitmap !== "undefined" && result instanceof ImageBitmap) return [result];
  return [];
}
