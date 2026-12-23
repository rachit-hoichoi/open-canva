import type { DesignDoc, Op, PlannedPage } from "@open-canva/core";
import { TRANSITION_SECONDS, frameOps } from "@open-canva/core";
import { footageOn, jobFor, shortSources, type FootageReader } from "./job.ts";
import { measure } from "./measure.ts";
import type { PaintJob } from "./tasks.ts";

export interface Still { ops: Op[]; t: number; first: number; count: number; pages: number[] }

/** Which planned pages are on screen at `t`: two while one gives way to the next. */
function visible(plan: PlannedPage[], t: number): number[] {
  let i = plan.findIndex((p) => t < p.end);
  if (i < 0) i = plan.length - 1;
  const p = plan[i], cut = p.page.transition && p.page.transition !== "none";
  return cut && i > 0 && t - p.start < Math.min(TRANSITION_SECONDS, (p.end - p.start) / 2) ? [i - 1, i] : [i];
}

/** Lets the page answer clicks and redraw before carrying on. */
const breathe = (): Promise<void> => {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  return s?.yield ? s.yield() : new Promise((r) => setTimeout(r));
};

/**
 * The pictures a video is made of, each with how many frames it stays up. A
 * page that has settled is one picture, not a hundred copies to draw.
 */
export async function* stills(doc: DesignDoc, plan: PlannedPage[], fps: number, seconds: number): AsyncGenerator<Still> {
  const total = Math.max(1, Math.round(seconds * fps));
  let cur: Still | null = null, key = "", rested = performance.now();
  for (let f = 0; f < total; f++) {
    if (performance.now() - rested > 12) { await breathe(); rested = performance.now(); }
    const t = (f + 0.001) / fps, pages = visible(plan, t);
    const ops = frameOps(plan, doc, t, { measure });
    const moving = pages.some((i) => footageOn(plan[i].page).length > 0);
    // Pictures by their short names: a data URL here is megabytes, every frame.
    const k = moving ? `#${f}` : JSON.stringify(shortSources(ops));
    if (cur && k === key) { cur.count++; continue; }
    if (cur) yield cur;
    cur = { ops, t, first: f, count: 1, pages };
    key = k;
  }
  if (cur) yield cur;
}

/** Draws a still at `k` output pixels per page unit. */
export async function stillJob(doc: DesignDoc, plan: PlannedPage[], s: Still, size: { width: number; height: number }, reader: FootageReader): Promise<{ job: PaintJob; onPage: boolean; transfer: Transferable[] }> {
  const frames = await reader.at(plan, s.t, s.pages);
  return jobFor(s.ops, { ...size, m: [size.width / doc.width, 0, 0, size.height / doc.height, 0, 0], matte: "#ffffff", frames });
}
