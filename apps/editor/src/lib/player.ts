import { frameOps, sourcesIn, pageOps, type Page, type PlannedPage } from "@open-canva/core";
import { context2d, footageOn, footageTime, loadBlob, loadDocFonts, measure, paintOps, playableUrl } from "@open-canva/render";

/** Pictures are decoded no larger than this: a 24-megapixel photo is 96 MB once unpacked. */
const LONGEST = 2560;

async function decode(blob: Blob): Promise<ImageBitmap> {
  const full = await createImageBitmap(blob), long = Math.max(full.width, full.height);
  if (long <= LONGEST) return full;
  const k = LONGEST / long;
  const small = await createImageBitmap(full, { resizeWidth: Math.round(full.width * k), resizeHeight: Math.round(full.height * k), resizeQuality: "high" });
  full.close();
  return small;
}

/**
 * Draws pages that move, for presenting and for previewing an animation. It
 * paints with the same code as the exports, so what is presented is what a
 * video of the design shows.
 */
export class Player {
  #canvas: HTMLCanvasElement;
  #size: { width: number; height: number };
  #pictures = new Map<string, Promise<ImageBitmap | null>>();
  #ready = new Map<string, ImageBitmap>();
  #films = new Map<string, HTMLVideoElement>();
  #silent: boolean;
  #gone = false;

  constructor(canvas: HTMLCanvasElement, size: { width: number; height: number }, silent = false) {
    this.#canvas = canvas; this.#size = size; this.#silent = silent;
  }

  /** Load what these pages need, and let go of everything else. */
  async prepare(pages: Page[]): Promise<void> {
    const wanted = new Set<string>(), films = new Set<string>(), waits: Promise<unknown>[] = [];
    waits.push(loadDocFonts({ pages }));
    for (const page of pages) {
      for (const src of sourcesIn(pageOps(page, this.#size, { measure }))) wanted.add(src);
      for (const el of footageOn(page)) {
        films.add(el.id);
        if (this.#films.has(el.id)) continue;
        const v = document.createElement("video");
        v.playsInline = true; v.preload = "auto";
        v.muted = this.#silent || el.muted; v.volume = Math.min(1, el.volume / 100);
        this.#films.set(el.id, v);
        waits.push(playableUrl(el.src).then((url) => new Promise<void>((done) => {
          if (!url) return done();
          v.onloadeddata = v.onerror = () => done();
          v.src = url; v.currentTime = el.trimStart;
        })));
      }
    }
    for (const [src, p] of this.#pictures) {
      if (wanted.has(src)) continue;
      this.#pictures.delete(src); this.#ready.delete(src);
      void p.then((b) => b?.close());
    }
    for (const [id, v] of this.#films) if (!films.has(id)) this.#drop(id, v);
    for (const src of wanted) {
      if (!src) continue;
      let p = this.#pictures.get(src);
      if (!p) {
        p = loadBlob(src).then((b) => (b ? decode(b) : null)).catch(() => null);
        this.#pictures.set(src, p);
        void p.then((b) => { if (b && this.#pictures.get(src) === p) this.#ready.set(src, b); });
      }
      waits.push(p);
    }
    await Promise.all(waits);
  }

  /** One moment of a plan. `playing` runs the footage; otherwise it holds still. */
  draw(plan: PlannedPage[], t: number, playing: boolean) {
    if (this.#gone) return;
    const { width, height } = this.#size, c = this.#canvas, ctx = context2d(c);
    const now = plan.find((p) => t < p.end) ?? plan[plan.length - 1];
    if (!now) return;
    const on = new Set<string>();
    for (const el of footageOn(now.page)) {
      const v = this.#films.get(el.id);
      if (!v || v.readyState < 1) continue;
      on.add(el.id);
      const at = footageTime(el, t - now.start);
      if (Math.abs(v.currentTime - at) > 0.35 && !v.seeking) v.currentTime = at;
      if (playing && v.paused) v.play().catch(() => { v.muted = true; void v.play().catch(() => {}); });
      if (!playing && !v.paused) v.pause();
    }
    for (const [id, v] of this.#films) if (!on.has(id) && !v.paused) v.pause();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(c.width / width, 0, 0, c.height / height, 0, 0);
    paintOps(ctx, frameOps(plan, this.#size, t, { measure }), (src, video) => {
      const v = video ? this.#films.get(video) : undefined;
      return v && v.readyState >= 2 ? v : this.#ready.get(src);
    });
  }

  #drop(id: string, v: HTMLVideoElement) {
    v.pause(); v.removeAttribute("src"); v.load();
    this.#films.delete(id);
  }

  dispose() {
    this.#gone = true;
    for (const [id, v] of this.#films) this.#drop(id, v);
    for (const p of this.#pictures.values()) void p.then((b) => b?.close());
    this.#pictures.clear(); this.#ready.clear();
  }
}
