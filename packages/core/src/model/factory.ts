import type {
  AnyElement, ChartElement, ChartType, Clip, DesignDoc, FrameElement, GroupElement, ImageElement, LineElement, Page,
  ShapeElement, ShapeKind, TableElement, TextEffect, TextElement, VectorElement, VectorPath, VideoElement,
} from "./types.ts";
import { CHART_COLORS } from "../lib/chart.ts";
import { unionBox } from "../lib/geometry.ts";
import { readableOn } from "../lib/color.ts";
import { inkPath } from "../lib/ink.ts";
import { evenShares } from "../lib/table.ts";
import { makeClip, makeTrack } from "../lib/timeline.ts";

export const uid = (p = "e") => `${p}_${Math.random().toString(36).slice(2, 10)}`;

/** Doc presets mirror the home-screen doc-type strip. */
export const PRESETS: Record<string, { label: string; w: number; h: number; video?: boolean; /** pixels per printed inch; 96 when unset */ dpi?: number }> = {
  presentation: { label: "Presentation (16:9)", w: 1920, h: 1080 },
  instagram: { label: "Instagram Post", w: 1080, h: 1080 },
  story: { label: "Instagram Story", w: 1080, h: 1920 },
  a4: { label: "A4 Document", w: 2480, h: 3508, dpi: 300 },
  businessCard: { label: "Business Card (US)", w: 1050, h: 600, dpi: 300 },
  poster: { label: "Poster", w: 1587, h: 2245 },
  flyer: { label: "Flyer", w: 1275, h: 1650, dpi: 150 },
  youtube: { label: "YouTube Thumbnail", w: 1280, h: 720 },
  logo: { label: "Logo", w: 500, h: 500 },
  facebook: { label: "Facebook Post", w: 1200, h: 630 },
  video: { label: "Landscape Video", w: 1920, h: 1080, video: true },
  mobileVideo: { label: "Mobile Video", w: 1080, h: 1920, video: true },
  whiteboard: { label: "Whiteboard", w: 1920, h: 1080 },
  custom: { label: "Custom", w: 1200, h: 800 },
};

/** How many of the design's pixels make a printed inch. */
export function printDpi(doc: Pick<DesignDoc, "preset" | "width" | "height">): number {
  const p = Object.values(PRESETS).find((x) => x.label === doc.preset);
  return (p && p.w === doc.width && p.h === doc.height && p.dpi) || 96;
}

export function makePage(background = "#ffffff", video = false): Page {
  return {
    id: uid("p"),
    background,
    elements: [],
    ...(video ? { duration: 5 } : {}),
  };
}

export function makeDoc(presetKey = "presentation"): DesignDoc {
  const p = PRESETS[presetKey] ?? PRESETS.presentation;
  const video = !!p.video;
  const first = makePage("#ffffff", video);
  return {
    id: uid("d"),
    title: "Untitled design",
    width: p.w,
    height: p.h,
    preset: p.label,
    video,
    pages: [first],
    // A video doc always has the three observed tracks. Track 0 carries the
    // scenes (one clip per page); 1 and 2 are empty until media is dropped in.
    ...(video
      ? {
          fps: 30,
          tracks: [
            makeTrack("video", "Scenes", 0),
            makeTrack("overlay", "Media", 1),
            makeTrack("audio", "Audio", 2),
          ],
          clips: [sceneClip(first.id, 0, first.duration ?? 5, 1)],
        }
      : {}),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

/** A scene clip stands in for a page on track 0. */
export function sceneClip(pageId: string, start: number, duration: number, n: number): Clip {
  return makeClip({
    kind: "scene",
    name: `Scene ${n}`,
    pageId,
    track: 0,
    start,
    sourceDuration: 600, // a scene can be stretched; it is not real media
    inPoint: 0,
    outPoint: duration,
  });
}

const base = (x: number, y: number, w: number, h: number) => ({
  id: uid(),
  x, y, w, h,
  rotation: 0,
  opacity: 1,
});

/** The three default text styles from the Text panel. */
export type TextPreset = "heading" | "subheading" | "body";

const TEXT_PRESETS: Record<TextPreset, { text: string; size: number; weight: number }> = {
  heading: { text: "Add a heading", size: 72, weight: 700 },
  subheading: { text: "Add a subheading", size: 40, weight: 600 },
  body: { text: "Add a little bit of body text", size: 24, weight: 400 },
};

export function makeText(preset: TextPreset, x: number, y: number, fontFamily = "Inter"): TextElement {
  const p = TEXT_PRESETS[preset];
  // Width is generous so the preset text fits on one line; height follows the
  // line box. Canva sizes the inserted box to the text, then lets side handles
  // reflow it.
  const w = Math.round(p.text.length * p.size * 0.52);
  const h = Math.round(p.size * 1.25);
  return {
    ...base(x - w / 2, y - h / 2, w, h),
    kind: "text",
    text: p.text,
    fontFamily,
    fontSize: p.size,
    fontWeight: p.weight,
    italic: false,
    underline: false,
    strikethrough: false,
    color: "#111319",
    align: "center",
    lineHeight: 1.25,
    letterSpacing: 0,
    textCase: "none",
    listStyle: "none",
    effect: { type: "none" },
    curve: 0,
  };
}

export function makeShape(shape: ShapeKind, x: number, y: number, size = 240): ShapeElement {
  return {
    ...base(x - size / 2, y - size / 2, size, size),
    kind: "shape",
    shape,
    fill: "#6d4aff",
    stroke: "transparent",
    strokeWidth: 0,
    strokeStyle: "solid",
    cornerRadius: shape === "rounded" ? 24 : 0,
  };
}

export function makeLine(x: number, y: number, len = 320): LineElement {
  return {
    ...base(x - len / 2, y - 1, len, 2),
    kind: "line",
    stroke: "#111319",
    strokeWidth: 2,
    strokeStyle: "solid",
    startCap: "none",
    endCap: "none",
    lineType: "straight",
  };
}

export function makeImage(src: string, x: number, y: number, w: number, h: number): ImageElement {
  return {
    ...base(x - w / 2, y - h / 2, w, h),
    kind: "image",
    src,
    fit: "cover",
    offsetX: 0.5,
    offsetY: 0.5,
    filters: { brightness: 100, contrast: 100, saturate: 100, blur: 0, grayscale: 0, sepia: 0, hueRotate: 0 },
    cornerRadius: 0,
  };
}

export function makeFrame(shape: ShapeKind, x: number, y: number, size = 320): FrameElement {
  return {
    ...base(x - size / 2, y - size / 2, size, size),
    kind: "frame",
    shape,
    fill: "#e7e7ee",
  };
}

/** Wraps existing elements in a group whose box is their union. Children must already be placed. */
export function makeGroupOf(children: AnyElement[]): GroupElement {
  const b = unionBox(children) ?? { x: 0, y: 0, w: 0, h: 0, rotation: 0 };
  return { ...b, id: uid("g"), kind: "group", opacity: 1, childIds: children.map((c) => c.id) };
}

/** A photo frame clipped to an arbitrary outline (path `d` in a `vw`×`vh` box), sized to that aspect. */
export function makeFrameFromPath(d: string, vw: number, vh: number, x: number, y: number, size = 320): FrameElement {
  const h = Math.round((size * vh) / vw);
  return { ...base(x - size / 2, y - h / 2, size, h), kind: "frame", shape: "rect", fill: "#e7e7ee", clip: { d, vw, vh } };
}

export const STICKY_COLORS = ["#ffe58a", "#ffc8a2", "#ffb8d2", "#d3c4ff", "#b4d8ff", "#bdeccb", "#ffffff"];
export const STICKY_NAMES = ["Yellow", "Orange", "Pink", "Purple", "Blue", "Green", "White"];

/** A note is a text box with a fill, so it edits, styles and exports as text. */
export function makeSticky(x: number, y: number, size = 260, fill = STICKY_COLORS[0]): TextElement {
  return {
    ...makeText("body", x, y),
    ...base(x - size / 2, y - size / 2, size, size),
    text: "", fill, color: readableOn(fill), fontSize: Math.round(size * 0.1), padding: Math.round(size * 0.09),
    cornerRadius: Math.round(size * 0.02), align: "left", vAlign: "top",
  };
}

/** A line between two points, turned to fit. */
export function makeLineBetween(x0: number, y0: number, x1: number, y1: number, strokeWidth = 4): LineElement {
  const len = Math.max(1, Math.hypot(x1 - x0, y1 - y0));
  return {
    ...makeLine((x0 + x1) / 2, (y0 + y1) / 2, len),
    y: (y0 + y1) / 2 - strokeWidth / 2, h: strokeWidth, strokeWidth,
    rotation: (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI,
  };
}

export function makeVector(paths: VectorPath[], vw: number, vh: number, x: number, y: number, w: number, h = (w * vh) / vw): VectorElement {
  return { ...base(x - w / 2, y - h / 2, w, h), kind: "vector", vw, vh, paths, color: "#111319", strokeWidth: 2 };
}

/** Pen and highlighter marks. `points` are in page space. */
export function makeInk(points: readonly (readonly [number, number])[], width: number, color: string, highlighter = false): VectorElement | null {
  const ink = inkPath(points, width);
  if (!ink) return null;
  return {
    ...base(ink.x, ink.y, ink.w, ink.h), kind: "vector", vw: ink.w, vh: ink.h,
    paths: [{ d: ink.d }], color, strokeWidth: width, ...(highlighter ? { blend: "multiply" as const, opacity: 0.55 } : {}),
  };
}

export function makeTable(rows: number, cols: number, x: number, y: number, w: number, h: number): TableElement {
  return {
    ...base(x - w / 2, y - h / 2, w, h), kind: "table",
    cells: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => ({ text: r === 0 ? `Column ${c + 1}` : "" }))),
    cols: evenShares(cols), rows: evenShares(rows),
    fontFamily: "Inter", fontSize: Math.max(8, Math.round(Math.min(h / rows / 2.6, w / cols / 8))), color: "#1f2430",
    fill: "#ffffff", altFill: "#f5f6fa", headerRow: true, headerFill: "#1f2430", headerColor: "#ffffff",
    borderColor: "#d9dce5", borderWidth: Math.max(1, Math.round(w / 700)), padding: Math.round(Math.min(h / rows, w / cols) * 0.14),
  };
}

export const CHART_KINDS: { id: ChartType; label: string }[] = [
  { id: "column", label: "Column" }, { id: "stacked", label: "Stacked column" }, { id: "bar", label: "Bar" },
  { id: "line", label: "Line" }, { id: "area", label: "Area" }, { id: "pie", label: "Pie" },
  { id: "donut", label: "Donut" }, { id: "progress", label: "Progress" },
];

export function makeChart(chart: ChartType, x: number, y: number, w: number, h: number): ChartElement {
  const parts = chart === "pie" || chart === "donut" || chart === "progress";
  const two = chart === "stacked" || chart === "line" || chart === "column";
  return {
    ...base(x - w / 2, y - h / 2, w, h), kind: "chart", chart, title: "",
    labels: parts ? ["Research", "Design", "Build", "Launch"] : ["Jan", "Feb", "Mar", "Apr", "May"],
    series: parts
      ? [{ name: "Share", values: chart === "progress" ? [90, 65, 40, 15] : [35, 28, 22, 15], color: CHART_COLORS[0] }]
      : [
          { name: "This year", values: [32, 41, 38, 52, 61], color: CHART_COLORS[0] },
          ...(two ? [{ name: "Last year", values: [24, 30, 33, 37, 42], color: CHART_COLORS[1] }] : []),
        ],
    palette: [...CHART_COLORS], showLegend: true, showValues: parts, showGrid: true,
    fontFamily: "Inter", fontSize: Math.max(8, Math.round(Math.min(w / 32, h / 18))), color: "#1f2430",
  };
}

export function makeVideo(src: string, x: number, y: number, w: number, h: number, duration: number, poster?: string): VideoElement {
  return {
    ...base(x - w / 2, y - h / 2, w, h), kind: "video", src, poster, duration, trimStart: 0, trimEnd: duration,
    volume: 100, muted: false, loop: true, fit: "cover", cornerRadius: 0,
    filters: { brightness: 100, contrast: 100, saturate: 100, blur: 0, grayscale: 0, sepia: 0, hueRotate: 0 },
  };
}

/** Photo grids as cells in fractions of the page: x, y, w, h. */
export const PHOTO_GRIDS: { id: string; label: string; cells: [number, number, number, number][] }[] = [
  { id: "one", label: "Full page", cells: [[0, 0, 1, 1]] },
  { id: "two-across", label: "Two side by side", cells: [[0, 0, .5, 1], [.5, 0, .5, 1]] },
  { id: "two-down", label: "Two stacked", cells: [[0, 0, 1, .5], [0, .5, 1, .5]] },
  { id: "three-across", label: "Three side by side", cells: [[0, 0, 1 / 3, 1], [1 / 3, 0, 1 / 3, 1], [2 / 3, 0, 1 / 3, 1]] },
  { id: "lead-left", label: "One large, two small", cells: [[0, 0, .62, 1], [.62, 0, .38, .5], [.62, .5, .38, .5]] },
  { id: "lead-top", label: "One wide, three below", cells: [[0, 0, 1, .6], [0, .6, 1 / 3, .4], [1 / 3, .6, 1 / 3, .4], [2 / 3, .6, 1 / 3, .4]] },
  { id: "quad", label: "Two by two", cells: [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, .5, .5], [.5, .5, .5, .5]] },
  { id: "brick", label: "Brick", cells: [[0, 0, .6, .5], [.6, 0, .4, .5], [0, .5, .4, .5], [.4, .5, .6, .5]] },
  { id: "five", label: "Five", cells: [[0, 0, .5, .5], [0, .5, .5, .5], [.5, 0, .5, 1 / 3], [.5, 1 / 3, .5, 1 / 3], [.5, 2 / 3, .5, 1 / 3]] },
  { id: "nine", label: "Three by three", cells: [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => [c / 3, r / 3, 1 / 3, 1 / 3] as [number, number, number, number])) },
];

/** A grid is frames laid edge to edge with one even gap, so photos drop straight in. */
export function makePhotoGrid(id: string, x: number, y: number, w: number, h: number, gap = 0): FrameElement[] {
  const grid = PHOTO_GRIDS.find((g) => g.id === id) ?? PHOTO_GRIDS[0];
  return grid.cells.map(([cx, cy, cw, ch]) => {
    const l = cx > 1e-6 ? gap / 2 : 0, t = cy > 1e-6 ? gap / 2 : 0;
    const r = cx + cw < 1 - 1e-6 ? gap / 2 : 0, b = cy + ch < 1 - 1e-6 ? gap / 2 : 0;
    return { ...makeFrame("rect", 0, 0, 1), x: x + cx * w + l, y: y + cy * h + t, w: cw * w - l - r, h: ch * h - t - b };
  });
}

/** The ids plus every member of any group among them, nested groups included. */
export function expandGroups(ids: string[], els: AnyElement[]): string[] {
  const out = new Set(ids);
  for (let grew = true; grew;) {
    grew = false;
    for (const e of els) {
      if (e.kind !== "group" || !out.has(e.id)) continue;
      for (const c of e.childIds) if (!out.has(c)) { out.add(c); grew = true; }
    }
  }
  return [...out];
}

/**
 * Clone several elements at once, pointing group members and frame children
 * at the copies. Cloning one at a time left a copied group referencing the
 * ORIGINAL members, so moving or deleting the copy acted on the originals.
 * A reference to an element outside `els` is dropped.
 */
export function cloneElements(els: AnyElement[], dx = 0, dy = 0): AnyElement[] {
  const copies = els.map((e) => cloneElement(e, dx, dy));
  const fresh = new Map(els.map((e, i) => [e.id, copies[i].id]));
  return copies.map((c) =>
    c.kind === "group" ? { ...c, childIds: c.childIds.flatMap((id) => fresh.get(id) ?? []) }
    : c.kind === "frame" && c.childId ? { ...c, childId: fresh.get(c.childId) }
    // a picture copied without its frame is a picture of its own
    : c.kind === "image" && c.frameId ? { ...c, frameId: fresh.get(c.frameId) }
    : c,
  );
}

/** Deep-clone an element with a fresh id (used by Duplicate / paste). */
export function cloneElement<T extends AnyElement>(el: T, dx = 0, dy = 0): T {
  return { ...structuredClone(el), id: uid(), x: el.x + dx, y: el.y + dy } as T;
}

/** What each text effect starts as when it is picked. */
export const TEXT_EFFECTS: Record<TextEffect["type"], TextEffect> = {
  none: { type: "none" },
  shadow: { type: "shadow", offset: 50, direction: 45, blur: 6, color: "#000000", transparency: 60 },
  lift: { type: "lift", intensity: 50 },
  hollow: { type: "hollow", thickness: 50 },
  splice: { type: "splice", thickness: 50, offset: 50, direction: 45, color: "#6d4aff" },
  outline: { type: "outline", thickness: 50, color: "#6d4aff" },
  echo: { type: "echo", offset: 50, direction: 45, color: "#6d4aff" },
  glitch: { type: "glitch", offset: 50, direction: 0 },
  neon: { type: "neon", intensity: 60 },
  background: { type: "background", roundness: 12, spread: 12, color: "#6d4aff", transparency: 0 },
};
