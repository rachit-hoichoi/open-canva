import type { AnyElement, DesignDoc, Page } from "../model/types.ts";
import type { Motion, Op, PageSceneOptions } from "./scene.ts";
import { pageOps } from "./scene.ts";

/**
 * Animation as a pure function of time, so Present mode, GIF and MP4 show the
 * same frame for the same second and frames can be drawn in any order, on any
 * core.
 */
export const ENTER_SECONDS = 0.7;
export const STAGGER_SECONDS = 0.14;
export const TRANSITION_SECONDS = 0.6;
export const DEFAULT_PAGE_SECONDS = 5;

export const TRANSITIONS = [
  { id: "none", label: "None" },
  { id: "dissolve", label: "Dissolve" },
  { id: "slide", label: "Slide" },
  { id: "push", label: "Push" },
  { id: "wipe", label: "Line wipe" },
  { id: "circle", label: "Circle wipe" },
  { id: "zoom", label: "Zoom" },
  { id: "fade", label: "Fade through black" },
] as const;
export type TransitionId = (typeof TRANSITIONS)[number]["id"];

const REST: Motion = { dx: 0, dy: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 };
const at = (m: Partial<Motion>): Motion => ({ ...REST, ...m });

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const outCubic = (p: number) => 1 - (1 - p) ** 3;
const inOut = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
const outBack = (p: number) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;
function outBounce(p: number): number {
  const n = 7.5625, d = 2.75;
  if (p < 1 / d) return n * p * p;
  if (p < 2 / d) return n * (p - 1.5 / d) ** 2 + 0.75;
  if (p < 2.5 / d) return n * (p - 2.25 / d) ** 2 + 0.9375;
  return n * (p - 2.625 / d) ** 2 + 0.984375;
}

/** Seconds the opening takes; typing runs at a readable pace instead. */
function enterSeconds(name: string, el: AnyElement): number {
  if (name === "Typewriter" && el.kind === "text") return Math.max(ENTER_SECONDS, Math.min(3.5, el.text.length * 0.045));
  return name === "Drift" ? 1.2 : ENTER_SECONDS;
}

/** The opening move at progress `p` (0 hidden, 1 at rest). An exit runs it backwards. */
function opening(name: string, p: number, el: AnyElement): Motion {
  const e = outCubic(p), left = 1 - e, fade = clamp01(p * 1.8);
  const reach = Math.max(40, Math.min(el.h, 300) * 0.5), side = Math.max(60, Math.min(el.w, 600) * 0.4);
  switch (name) {
    case "Typewriter": return el.kind === "text" ? at({ reveal: p }) : at({ opacity: p > 0 ? 1 : 0, cut: [0, 0, 1 - p, 0] });
    case "Ascend": return at({ dy: reach * left, opacity: fade });
    case "Rise": return at({ dy: reach * 0.6 * left, opacity: e });
    case "Shift": return at({ dy: reach * left, opacity: fade, cut: [0, 0, 0, left * 0.6] });
    case "Merge": return at({ dx: -side * left, scale: 1 + 0.12 * left, opacity: fade });
    case "Block": return at({ cut: [0, 0, left, 0], opacity: p > 0 ? 1 : 0 });
    case "Wipe": return at({ cut: [0, 0, 1 - inOut(p), 0], opacity: p > 0 ? 1 : 0 });
    case "Burst": return at({ scale: Math.max(0.01, outBack(p)), opacity: fade });
    case "Pop": return at({ scale: Math.max(0.01, 0.6 + 0.4 * outBack(p)), opacity: fade });
    case "Bounce": return at({ dy: -(el.y + el.h) * (1 - outBounce(p)) * 0.5, opacity: fade });
    case "Roll": return at({ dx: -side * left, rotate: -180 * left, opacity: fade });
    case "Skate": return at({ dx: -(el.x + el.w) * left, opacity: p > 0 ? 1 : 0 });
    case "Pan": return at({ dx: -side * left, opacity: fade });
    case "Spread": return at({ cut: [left / 2, 0, left / 2, 0], opacity: p > 0 ? 1 : 0 });
    case "Blur": return at({ blur: 24 * left, opacity: fade });
    case "Drift": return at({ dx: 30 * left, dy: 18 * left, opacity: e });
    case "Tumble": return at({ dy: -reach * left, rotate: 28 * left, opacity: fade });
    case "Stomp": return at({ scale: 1 + 1.4 * (1 - p) ** 2, opacity: fade });
    case "Neon": return at({ opacity: p >= 1 ? 1 : [0, 0.8, 0.15, 0.9, 0.3, 1][Math.min(5, Math.floor(p * 6))] });
    default: return at({ opacity: e });
  }
}

/** Animations that carry on for as long as the page is up. */
function looping(name: string, t: number): Motion | null {
  const wave = (seconds: number) => Math.sin((t / seconds) * Math.PI * 2);
  switch (name) {
    case "Breathe": return at({ scale: 1 + 0.04 * wave(3) });
    case "Rotate": return at({ rotate: (t * 60) % 360 });
    case "Pulse": return at({ scale: 1 + 0.07 * Math.max(0, wave(1)) });
    case "Wiggle": return at({ rotate: 4 * wave(0.45) });
    case "Flicker": return at({ opacity: 0.72 + 0.28 * Math.sin(t * 21) * Math.sin(t * 7.3) });
    default: return null;
  }
}

/** When each animated element starts: in page order, one just after another. */
export function startTimes(page: Page): Map<string, number> {
  const out = new Map<string, number>();
  for (const el of page.elements) if (el.animation && !el.hidden) out.set(el.id, out.size * STAGGER_SECONDS);
  return out;
}

/** Seconds until everything on a page has arrived. */
export function settleTime(page: Page): number {
  const starts = startTimes(page);
  return page.elements.reduce((n, el) => {
    const s = starts.get(el.id);
    return s === undefined || el.animateOn === "exit" ? n : Math.max(n, s + enterSeconds(el.animation!, el));
  }, 0);
}

/**
 * What each element is doing `t` seconds into its page. `duration` is when the
 * page ends; leave it out while presenting, where a page waits for a click.
 */
export function motionAt(page: Page, t: number, duration?: number): (el: AnyElement) => Motion | undefined {
  const starts = startTimes(page);
  return (el) => {
    const name = el.animation;
    const start = starts.get(el.id);
    if (!name || start === undefined) return undefined;
    const loop = looping(name, t);
    if (loop) return loop;
    const length = enterSeconds(name, el), when = el.animateOn ?? "enter";
    if (when !== "exit") {
      const p = clamp01((t - start) / length);
      if (p < 1) return opening(name, p, el);
    }
    if (when !== "enter" && duration !== undefined) {
      const p = clamp01((duration - t) / Math.min(length, duration / 2));
      if (p < 1) return opening(name, p, el);
    }
    return undefined;
  };
}

/** Two pages part-way through a change from one to the other. */
export function transitionOps(id: string, from: Op[], to: Op[], p: number, { width: w, height: h }: { width: number; height: number }): Op[] {
  const e = inOut(clamp01(p));
  const layer = (ops: Op[], x = 0, y = 0, opacity = 1, scale = 1, clip?: string): Op => ({
    t: "group", m: [scale, 0, 0, scale, x + (w - w * scale) / 2, y + (h - h * scale) / 2], opacity, ops, clip,
  });
  const box = `M0 0 H${w} V${h} H0 Z`;
  switch (id) {
    case "dissolve": return [layer(from), layer(to, 0, 0, e)];
    case "slide": return [layer(from), layer(to, w * (1 - e), 0, 1, 1, box)];
    case "push": return [layer(from, -w * e, 0, 1, 1, box), layer(to, w * (1 - e), 0, 1, 1, box)];
    case "wipe": return [layer(from), layer(to, 0, 0, 1, 1, `M0 0 H${w * e} V${h} H0 Z`)];
    case "circle": {
      const r = Math.max(0.01, (Math.hypot(w, h) / 2) * e);
      return [layer(from), layer(to, 0, 0, 1, 1, `M${w / 2 - r} ${h / 2} A${r} ${r} 0 1 1 ${w / 2 + r} ${h / 2} A${r} ${r} 0 1 1 ${w / 2 - r} ${h / 2} Z`)];
    }
    case "zoom": return [layer(from, 0, 0, 1 - e, 1 + 0.25 * e), layer(to, 0, 0, e, 0.8 + 0.2 * e)];
    case "fade": {
      const black: Op = { t: "rect", x: 0, y: 0, w, h, r: 0, fill: "#000000" };
      return [black, p < 0.5 ? layer(from, 0, 0, 1 - e * 2) : layer(to, 0, 0, e * 2 - 1)];
    }
    default: return p < 0.5 ? from : to;
  }
}

export interface PlannedPage { index: number; page: Page; start: number; end: number }

/** Pages laid end to end in time. Hidden pages are left out. */
export function planPages(doc: Pick<DesignDoc, "pages" | "clips">): PlannedPage[] {
  const out: PlannedPage[] = [];
  let t = 0;
  // On a video the scene clips own the order and the lengths.
  const scenes = (doc.clips ?? []).filter((c) => c.kind === "scene" && c.pageId).sort((a, b) => a.start - b.start);
  const queue = scenes.length
    ? scenes.map((c) => ({ index: doc.pages.findIndex((p) => p.id === c.pageId), seconds: (c.outPoint - c.inPoint) / (c.speed || 1), at: c.start as number | undefined }))
    : doc.pages.map((p, index) => ({ index, seconds: p.duration ?? DEFAULT_PAGE_SECONDS, at: undefined }));
  for (const q of queue) {
    const page = doc.pages[q.index];
    if (!page || page.hidden || q.seconds <= 0) continue;
    const start = q.at ?? t;
    out.push({ index: q.index, page, start, end: start + q.seconds });
    t = start + q.seconds;
  }
  return out;
}

export const plannedSeconds = (plan: PlannedPage[]) => plan.reduce((n, p) => Math.max(n, p.end), 0);

/** The whole design at one moment, transitions and animations included. */
export function frameOps(plan: PlannedPage[], size: { width: number; height: number }, t: number, opts: PageSceneOptions): Op[] {
  if (!plan.length) return [];
  let i = plan.findIndex((p) => t < p.end);
  if (i < 0) i = plan.length - 1;
  const cur = plan[i], local = Math.max(0, t - cur.start), length = cur.end - cur.start;
  const draw = (p: PlannedPage, at: number) => pageOps(p.page, size, { ...opts, motionOf: motionAt(p.page, at, p.end - p.start) });
  const prev = plan[i - 1];
  const id = prev?.page.transition;
  const span = Math.min(TRANSITION_SECONDS, length / 2);
  if (id && id !== "none" && local < span) {
    const last = pageOps(prev.page, size, opts);
    return transitionOps(id, last, draw(cur, local), local / span, size);
  }
  return draw(cur, local);
}
