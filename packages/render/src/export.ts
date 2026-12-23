import type { AudioAsset, DesignDoc, Page } from "@open-canva/core";
import { fontsIn, pageOps } from "@open-canva/core";
import { loadBlob } from "./assets.ts";
import { blobToDataUrl, embeddedFontCss, loadDocFonts } from "./fonts.ts";
import { makeGif } from "./gif.ts";
import { pageJob } from "./job.ts";
import { measure } from "./measure.ts";
import { makeMp4 } from "./mp4.ts";
import { makePdf } from "./pdf.ts";
import { inOrder, run } from "./pool.ts";
import { makePptx } from "./pptx.ts";
import { opsToSvg } from "./svg.ts";
import { zip } from "./zip.ts";

/**
 * One way out for every format. The page is always described by the same
 * `pageOps`, so a download cannot look different from the canvas, and the
 * drawing itself runs on the worker pool, one page to a core.
 */
export type ExportFormat = "png" | "jpg" | "svg" | "pdf" | "pptx" | "gif" | "mp4";

export interface ExportOptions {
  /** pixels per design unit, for pictures and PDF */
  scale?: number;
  /** every visible page instead of the current one */
  allPages?: boolean;
  /** exactly these pages, by position */
  pages?: number[];
  transparent?: boolean;
  quality?: number;
  /** PDF with bleed and crop marks */
  print?: boolean;
  cmyk?: boolean;
  /** width in pixels, for GIF and MP4 */
  width?: number;
  fps?: number;
  audio?: AudioAsset[];
  signal?: AbortSignal;
  onProgress?: (done: number) => void;
}
export interface Exported { blob: Blob; filename: string; notes: string[] }

/** A page as a self-contained SVG document. Call `loadDocFonts` first. */
export function pageToSvg(doc: Pick<DesignDoc, "width" | "height">, page: Page, opts: { transparent?: boolean; style?: string; href?: (src: string) => string | undefined; sizeOf?: (src: string) => { w: number; h: number } | undefined } = {}): string {
  const { width: w, height: h } = doc;
  const body = opsToSvg(pageOps(page, { width: w, height: h }, { measure, transparent: opts.transparent }), { prefix: `p${page.id.replace(/\W/g, "")}`, href: opts.href, sizeOf: opts.sizeOf });
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${opts.style ? `<style>${opts.style}</style>` : ""}${body}</svg>`;
}

/** The same, with its fonts and pictures inside, so it opens anywhere. */
async function standaloneSvg(doc: DesignDoc, page: Page, transparent?: boolean): Promise<string> {
  const ops = pageOps(page, doc, { measure, transparent });
  const sources = new Map<string, { url: string; w: number; h: number }>();
  for (const src of new Set(page.elements.flatMap((e) => (e.kind === "image" ? [e.src] : e.kind === "video" && e.poster ? [e.poster] : [])))) {
    const blob = await loadBlob(src);
    if (!blob) continue;
    try {
      const b = await createImageBitmap(blob);
      sources.set(src, { url: src.startsWith("data:") ? src : await blobToDataUrl(blob), w: b.width, h: b.height });
      b.close();
    } catch { /* drawn as a grey box, like everywhere else */ }
  }
  return pageToSvg(doc, page, { transparent, style: await embeddedFontCss(fontsIn(ops)), href: (s) => sources.get(s)?.url, sizeOf: (s) => sources.get(s) });
}

export async function exportDesign(state: { doc: DesignDoc; pageIndex: number }, format: ExportFormat, o: ExportOptions = {}): Promise<Exported> {
  const { doc } = state, scale = o.scale ?? 2;
  const name = (doc.title || "design").replace(/[^\p{L}\p{N}\- _]+/gu, "").trim() || "design";
  await loadDocFonts(doc);
  const shown = doc.pages.filter((p) => !p.hidden);
  const whole = o.allPages || format === "pdf" || format === "pptx" || format === "gif" || format === "mp4";
  const pages = o.pages ? o.pages.map((i) => doc.pages[i]).filter(Boolean) : whole && shown.length ? shown : [doc.pages[state.pageIndex] ?? doc.pages[0]];
  const progress = { signal: o.signal, onProgress: o.onProgress };
  const done = (blob: Blob, ext: string, notes: string[] = []): Exported => ({ blob, filename: `${name}.${ext}`, notes });

  if (format === "pdf") return done(await makePdf(doc, pages, { ...progress, scale: o.scale, print: o.print, cmyk: o.cmyk, quality: o.quality }), "pdf");
  if (format === "pptx") return done(await makePptx(doc, pages, progress), "pptx");
  if (format === "gif" || format === "mp4") {
    const film = { ...doc, pages };
    const movie = { width: o.width ?? Math.min(doc.width, format === "gif" ? 720 : 1920), fps: o.fps ?? (format === "gif" ? 12.5 : 30), ...progress };
    if (format === "gif") return done(await makeGif(film, movie), "gif");
    const { blob, notes } = await makeMp4(film, o.audio ?? [], movie);
    return done(blob, "mp4", notes);
  }

  const files: { name: string; data: Blob }[] = [];
  const label = (i: number) => `${name}${pages.length > 1 ? `-${String(i + 1).padStart(String(pages.length).length, "0")}` : ""}.${format}`;
  if (format === "svg") {
    for (const [i, p] of pages.entries()) {
      o.signal?.throwIfAborted();
      files.push({ name: label(i), data: new Blob([await standaloneSvg(doc, p, o.transparent)], { type: "image/svg+xml" }) });
      o.onProgress?.((i + 1) / pages.length);
    }
  } else {
    const type = format === "png" ? "image/png" : "image/jpeg";
    const jobs = inOrder(async (i) => {
      if (i >= pages.length) return null;
      const { job, onPage, transfer } = await pageJob(doc, pages[i], Math.round(doc.width * scale), { transparent: o.transparent && format === "png", matte: format === "jpg" ? "#ffffff" : undefined });
      return { task: { kind: "file" as const, job, type, quality: o.quality ?? 0.92 }, info: i, onPage, transfer };
    }, o.signal);
    for await (const { result, info } of jobs) {
      files.push({ name: label(info), data: result });
      o.onProgress?.(files.length / pages.length);
    }
  }
  if (files.length === 1) return { blob: files[0].data, filename: files[0].name, notes: [] };
  // Browsers block a page that starts many downloads, so several go as one.
  return done(await zip(files), "zip");
}

export function triggerDownload(blobOrUrl: Blob | string, filename: string) {
  const url = typeof blobOrUrl === "string" ? blobOrUrl : URL.createObjectURL(blobOrUrl);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  // Long enough for the browser to have opened a large file.
  if (typeof blobOrUrl !== "string") setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadDesign(state: { doc: DesignDoc; pageIndex: number }, format: ExportFormat, opts: ExportOptions = {}): Promise<string[]> {
  const { blob, filename, notes } = await exportDesign(state, format, opts);
  triggerDownload(blob, filename);
  return notes;
}

/** A small picture of a page, drawn on another core when there is one. */
export async function pageThumb(doc: DesignDoc, page: Page, w = 160): Promise<Blob> {
  await loadDocFonts({ pages: [page] });
  const { job, onPage, transfer } = await pageJob(doc, page, w);
  return run({ kind: "file", job, type: "image/webp", quality: 0.8 }, { onPage, transfer });
}
