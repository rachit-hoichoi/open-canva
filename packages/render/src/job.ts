import type { AnyElement, DesignDoc, Mat, Op, Page, PlannedPage, VideoElement } from "@open-canva/core";
import { fontsIn, pageOps, sourcesIn } from "@open-canva/core";
import { loadBlob, playableUrl, sourceId } from "./assets.ts";
import { facesFor } from "./fonts.ts";
import { measure } from "./measure.ts";
import type { PaintJob } from "./tasks.ts";

/** Links are for the file formats; a painted picture has no use for them. */
export function shortSources(ops: Op[]): Op[] {
  return ops.map((o) => (o.t === "group" ? { ...o, ops: shortSources(o.ops) }
    : o.t === "image" ? { ...o, src: o.src && sourceId(o.src) } : o));
}

export interface JobOptions {
  width: number;
  height: number;
  /** page units to output pixels */
  m: Mat;
  matte?: string;
  frames?: PaintJob["frames"];
}

/** Everything a worker needs to draw `ops` without asking the page again. */
export async function jobFor(ops: Op[], o: JobOptions): Promise<{ job: PaintJob; onPage: boolean; transfer: Transferable[] }> {
  const [faces, pictures] = await Promise.all([
    facesFor(fontsIn(ops)),
    Promise.all([...sourcesIn(ops)].map(async (src) => ({ id: sourceId(src), blob: await loadBlob(src) }))),
  ]);
  return {
    job: { ...o, ops: shortSources(ops), faces: faces ?? [], pictures: pictures.filter((p): p is { id: string; blob: Blob } => !!p.blob) },
    onPage: faces === null,
    transfer: (o.frames ?? []).map((f) => f.bitmap),
  };
}

/** A page at rest, sized to `width` output pixels. */
export function pageJob(doc: Pick<DesignDoc, "width" | "height">, page: Page, width: number, opts: { transparent?: boolean; matte?: string } = {}) {
  const k = width / doc.width;
  return jobFor(pageOps(page, doc, { measure, transparent: opts.transparent }), {
    width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(doc.height * k)), m: [k, 0, 0, k, 0, 0], matte: opts.matte,
  });
}

/** Seconds into a clip's file at `t` seconds of its page. */
export function footageTime(el: VideoElement, t: number): number {
  const start = el.trimStart, length = Math.max(0.05, el.trimEnd - start);
  return start + (el.loop ? Math.max(0, t) % length : Math.min(Math.max(0, t), length - 0.02));
}

export const footageOn = (page: Page): VideoElement[] =>
  page.elements.filter((e: AnyElement): e is VideoElement => e.kind === "video" && !e.hidden);

/** Steps video files to exact moments, for exports that are not in real time. */
export class FootageReader {
  #players = new Map<string, Promise<HTMLVideoElement | null>>();

  #player(el: VideoElement) {
    let p = this.#players.get(el.id);
    if (!p) {
      p = playableUrl(el.src).then((url) => {
        if (!url) return null;
        const v = document.createElement("video");
        v.muted = true; v.playsInline = true; v.preload = "auto"; v.crossOrigin = "anonymous";
        v.src = url;
        return new Promise<HTMLVideoElement | null>((res) => {
          v.onloadeddata = () => res(v);
          v.onerror = () => res(null);
        });
      });
      this.#players.set(el.id, p);
    }
    return p;
  }

  async frame(el: VideoElement, t: number): Promise<{ id: string; bitmap: ImageBitmap } | null> {
    const v = await this.#player(el);
    if (!v) return null;
    if (Math.abs(v.currentTime - t) > 0.004) {
      await new Promise<void>((res) => {
        const done = () => { clearTimeout(late); v.removeEventListener("seeked", done); res(); };
        const late = setTimeout(done, 3000);
        v.addEventListener("seeked", done);
        v.currentTime = t;
      });
    }
    try { return { id: el.id, bitmap: await createImageBitmap(v) }; } catch { return null; }
  }

  /** Frames for every clip visible at `t` seconds of the whole design. */
  async at(plan: PlannedPage[], t: number, pages: number[]): Promise<NonNullable<PaintJob["frames"]>> {
    const out: NonNullable<PaintJob["frames"]> = [];
    for (const i of pages) for (const el of footageOn(plan[i].page)) {
      const f = await this.frame(el, footageTime(el, Math.min(t, plan[i].end) - plan[i].start));
      if (f) out.push(f);
    }
    return out;
  }

  async close() {
    for (const p of this.#players.values()) { const v = await p; if (v) { v.removeAttribute("src"); v.load(); } }
    this.#players.clear();
  }
}
