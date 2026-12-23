import type { FontSpec, Measure, TextMetrics } from "@open-canva/core";

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Quotes and brackets are dropped so a font name cannot break out of the string. */
export const cleanFamily = (f: string) => f.replace(/["'\\;{}<>]/g, "");
export const fontCss = (f: FontSpec) => `${f.italic ? "italic " : ""}${f.weight} ${f.size}px "${cleanFamily(f.family)}", system-ui, sans-serif`;

let ctx: Ctx2D | null = null;
function context(): Ctx2D {
  if (ctx) return ctx;
  ctx = typeof OffscreenCanvas !== "undefined"
    ? new OffscreenCanvas(1, 1).getContext("2d")!
    : document.createElement("canvas").getContext("2d")!;
  return ctx;
}

/** Older Safari ignores letterSpacing on a canvas, so it is added by hand there. */
export const hasLetterSpacing = (c: Ctx2D) => "letterSpacing" in c;

const cache = new Map<string, TextMetrics>();
let version = 0;

/** Bumped whenever a font arrives; widths measured before then are stale. */
export const measureVersion = () => version;
export function resetMeasure() { cache.clear(); version++; }

export const measure: Measure = (text, font, spacing) => {
  const key = `${font.italic ? 1 : 0}|${font.weight}|${font.size}|${font.family}|${spacing}|${text}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = context();
  c.font = fontCss(font);
  const native = hasLetterSpacing(c);
  if (native) c.letterSpacing = `${spacing}px`;
  const m = c.measureText(text);
  const out: TextMetrics = {
    width: m.width + (native ? 0 : spacing * [...text].length),
    ascent: m.fontBoundingBoxAscent ?? font.size * 0.8,
    descent: m.fontBoundingBoxDescent ?? font.size * 0.2,
  };
  if (cache.size > 20_000) cache.clear();
  cache.set(key, out);
  return out;
};
