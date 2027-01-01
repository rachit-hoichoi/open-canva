import type {
  AnyElement, CropRect, FrameElement, ImageElement, ImageFilters, LineElement, Page, ShapeElement, TextEffect, TextElement,
  VectorElement, VideoElement,
} from "../model/types.ts";
import { chartOps } from "./chart.ts";
import { withAlpha } from "./color.ts";
import { curvedTextPath } from "./curve.ts";
import { graphemes, layoutText, listIndent, paragraphOf, textInset } from "./layout.ts";
import type { FontSpec, Measure } from "./layout.ts";
import type { Mat } from "./path.ts";
import { multiply, scalePath } from "./path.ts";
import { applyCase } from "./richtext.ts";
import { shapePath } from "./shapes.ts";
import { tableOps } from "./table.ts";

/**
 * A page as a list of drawing instructions.
 *
 * Every renderer (the editor's canvas, thumbnails, PNG, SVG, PDF, GIF, MP4 and
 * Present mode) draws this list and nothing else. An element kind or a text
 * effect is therefore described once, and what is on screen is what downloads.
 */
export interface Shadow { dx: number; dy: number; blur: number; color: string }
export interface Stroke { color: string; width: number; dash?: number[]; cap?: "round" | "butt"; join?: "round" | "miter" }

export interface GroupOp {
  t: "group";
  m: Mat;
  opacity: number;
  ops: Op[];
  /** path data in the group's own space */
  clip?: string;
  /** px, applied to the group as a whole */
  blur?: number;
  blend?: "multiply";
  id?: string;
}
export interface RectOp { t: "rect"; x: number; y: number; w: number; h: number; r: number; fill?: string; stroke?: Stroke; shadow?: Shadow }
/** `box` is what a gradient fill spans. */
export interface PathOp { t: "path"; d: string; box: [number, number, number, number]; fill?: string; stroke?: Stroke; evenodd?: boolean; shadow?: Shadow }
export interface TextOp {
  t: "text";
  text: string;
  x: number;
  y: number;
  width: number;
  font: FontSpec;
  spacing: number;
  fill?: string;
  stroke?: Stroke;
  shadows?: Shadow[];
  underline?: boolean;
  strike?: boolean;
  /** radians about (x, y); letters on a curve */
  angle?: number;
  link?: string;
  /** right-to-left run: renderers shape and anchor it from the right */
  rtl?: boolean;
}
export interface ImageOp {
  t: "image";
  src: string;
  /** element id, when the pixels come from a playing video rather than `src` */
  video?: string;
  x: number; y: number; w: number; h: number; r: number;
  fit: "cover" | "contain" | "fill";
  ox: number; oy: number;
  crop?: CropRect;
  filters?: ImageFilters;
}
export type Op = GroupOp | RectOp | PathOp | TextOp | ImageOp;

export interface SceneContext {
  measure: Measure;
  /** the image a frame holds */
  childOf?: (el: FrameElement) => ImageElement | undefined;
  /** characters of text to show, for the typing animation */
  reveal?: number;
}

export const NEUTRAL_FILTERS: ImageFilters = {
  brightness: 100, contrast: 100, saturate: 100, blur: 0, grayscale: 0, sepia: 0, hueRotate: 0,
};
export const isNeutral = (f: ImageFilters | undefined): boolean =>
  !f || (Object.keys(NEUTRAL_FILTERS) as (keyof ImageFilters)[]).every((k) => (f[k] ?? NEUTRAL_FILTERS[k]) === NEUTRAL_FILTERS[k]);

/** CSS / canvas filter string. `scale` converts the blur to device pixels. */
export function filterCss(f: ImageFilters, scale = 1): string {
  return [
    f.brightness !== 100 && `brightness(${f.brightness}%)`,
    f.contrast !== 100 && `contrast(${f.contrast}%)`,
    f.saturate !== 100 && `saturate(${f.saturate}%)`,
    f.blur && `blur(${+(f.blur * scale).toFixed(2)}px)`,
    f.grayscale && `grayscale(${f.grayscale}%)`,
    f.sepia && `sepia(${f.sepia}%)`,
    f.hueRotate && `hue-rotate(${f.hueRotate}deg)`,
  ].filter(Boolean).join(" ") || "none";
}

/** Which part of the source goes where, from the picture's natural size. */
export function placeImage(nw: number, nh: number, op: Pick<ImageOp, "x" | "y" | "w" | "h" | "fit" | "ox" | "oy" | "crop">) {
  const c = op.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  let sx = c.x * nw, sy = c.y * nh, sw = Math.max(1e-3, c.w * nw), sh = Math.max(1e-3, c.h * nh);
  let { x, y, w, h } = op;
  if (op.fit === "cover") {
    const k = Math.max(w / sw, h / sh);
    const vw = w / k, vh = h / k;
    sx += (sw - vw) * op.ox; sy += (sh - vh) * op.oy;
    sw = vw; sh = vh;
  } else if (op.fit === "contain") {
    const k = Math.min(w / sw, h / sh);
    const dw = sw * k, dh = sh * k;
    x += (w - dw) * op.ox; y += (h - dh) * op.oy;
    w = dw; h = dh;
  }
  return { sx, sy, sw, sh, x, y, w, h };
}

const polar = (offset: number, direction: number, size: number) => {
  const d = (offset / 100) * size, a = (direction * Math.PI) / 180;
  return { x: Math.cos(a) * d, y: Math.sin(a) * d };
};

/** Fill, stroke and shadows for one run under a text effect. */
export function effectPaint(e: TextEffect, size: number, color: string): Pick<TextOp, "fill" | "stroke" | "shadows"> {
  const outline = (thickness: number, c: string): Stroke => ({ color: c, width: (thickness / 100) * (size / 12), join: "round" });
  switch (e.type) {
    case "shadow": {
      const o = polar(e.offset, e.direction, size);
      return { fill: color, shadows: [{ dx: o.x, dy: o.y, blur: e.blur, color: withAlpha(e.color, 1 - e.transparency / 100) }] };
    }
    case "lift": {
      const i = e.intensity / 100;
      return { fill: color, shadows: [{ dx: 0, dy: i * 6, blur: i * 18, color: `rgba(0,0,0,${+(0.15 + e.intensity / 400).toFixed(3)})` }] };
    }
    case "hollow": return { stroke: outline(e.thickness, color) };
    case "outline": return { fill: color, stroke: outline(e.thickness, e.color) };
    case "splice": {
      const o = polar(e.offset, e.direction, size);
      return { stroke: outline(e.thickness, color), shadows: [{ dx: o.x, dy: o.y, blur: 0, color: e.color }] };
    }
    case "echo": {
      const o = polar(e.offset, e.direction, size);
      return { fill: color, shadows: [
        { dx: o.x, dy: o.y, blur: 0, color: withAlpha(e.color, 0.5) },
        { dx: o.x * 2, dy: o.y * 2, blur: 0, color: withAlpha(e.color, 0.25) }] };
    }
    case "glitch": {
      const o = polar(e.offset, e.direction, size);
      return { fill: color, shadows: [
        { dx: o.x, dy: o.y, blur: 0, color: "#00e5ff" }, { dx: -o.x, dy: -o.y, blur: 0, color: "#ff2d78" }] };
    }
    case "neon": {
      const i = e.intensity / 100;
      return { fill: color, shadows: [4, 12, 26].map((b) => ({ dx: 0, dy: 0, blur: b * i, color })) };
    }
    default: return { fill: color };
  }
}

function textOps(el: TextElement, ctx: SceneContext): Op[] {
  const ops: Op[] = [];
  const r = el.cornerRadius ?? 0;
  if (el.fill) ops.push({ t: "rect", x: 0, y: 0, w: el.w, h: el.h, r, fill: el.fill });
  if (el.effect.type === "background") {
    const e = el.effect;
    ops.push({ t: "rect", x: 0, y: 0, w: el.w, h: el.h, r: e.roundness, fill: withAlpha(e.color, 1 - e.transparency / 100) });
  }
  if (el.curve && curvedTextPath(el.w, el.h, el.curve, el.fontSize)) return [...ops, ...curvedOps(el, ctx)];

  const inset = textInset(el), indent = listIndent(el);
  const p = paragraphOf(el);
  const lay = layoutText(el.text, el.spans, p, Math.max(1, el.w - inset * 2 - indent), ctx.measure);
  const room = el.h - inset * 2;
  const y0 = inset + (el.vAlign === "top" ? 0 : el.vAlign === "bottom" ? room - lay.height : (room - lay.height) / 2);
  // RTL keeps the indent gutter (and list marker) on the right; LTR on the left.
  const rtl = lay.dir === "rtl";
  const x0 = inset + (rtl ? 0 : indent);

  let left = ctx.reveal ?? Infinity;
  let item = 0;
  for (const line of lay.lines) {
    if (left <= 0) break;
    if (indent && (line.start === 0 || el.text[line.start - 1] === "\n")) {
      item++;
      const font: FontSpec = { family: el.fontFamily, size: el.fontSize, weight: el.fontWeight, italic: el.italic };
      const mark = el.listStyle === "number" ? `${item}.` : "•";
      const w = ctx.measure(mark, font, 0).width;
      const gap = el.fontSize * (el.listStyle === "number" ? 0.28 : 0.45);
      // LTR: marker in the left gutter, before the first run. RTL: in the right gutter, past the text's right edge.
      const markX = rtl ? x0 + (el.w - inset * 2 - indent) + gap : x0 + (line.runs[0]?.x ?? line.x) - gap - w;
      ops.push({ t: "text", text: mark, x: markX, y: y0 + line.baseline, width: w, font, spacing: 0, ...effectPaint(el.effect, el.fontSize, el.color) });
    }
    for (const run of line.runs) {
      if (left <= 0) break;
      const text = left < run.text.length ? run.text.slice(0, left) : run.text;
      left -= run.text.length;
      if (!text) continue;
      ops.push({
        t: "text", text, x: x0 + run.x, y: y0 + line.baseline, font: run.font, spacing: p.letterSpacing,
        width: text === run.text ? run.width : ctx.measure(text, run.font, p.letterSpacing).width,
        ...effectPaint(el.effect, run.font.size, run.color),
        underline: run.underline || undefined, strike: run.strike || undefined, link: run.link,
        rtl: run.rtl || undefined,
      });
    }
  }
  return ops;
}

/** Letters placed one at a time along the arc. */
function curvedOps(el: TextElement, ctx: SceneContext): Op[] {
  const ops: Op[] = [];
  const lines = el.text.split("\n");
  const lh = el.fontSize * el.lineHeight, first = -((lines.length - 1) * lh) / 2;
  const spacing = el.letterSpacing * el.fontSize;
  let left = ctx.reveal ?? Infinity;
  let offset = 0;
  lines.forEach((raw, i) => {
    const arc = curvedTextPath(el.w, el.h, el.curve, el.fontSize, first + i * lh);
    const base = offset;
    offset += raw.length + 1;
    if (!arc) return;
    let at = base;
    const letters = graphemes(raw).map((g) => {
      const span = el.spans?.find((s) => s.start <= at && s.end > at);
      const font: FontSpec = {
        family: span?.fontFamily ?? el.fontFamily, size: span?.fontSize ?? el.fontSize,
        weight: span?.fontWeight ?? el.fontWeight, italic: span?.italic ?? el.italic,
      };
      const text = applyCase(g, el.textCase, el.text.slice(Math.max(0, at - 1), at));
      at += g.length;
      return { text, font, color: span?.color ?? el.color, w: ctx.measure(text, font, spacing).width };
    });
    const total = letters.reduce((n, l) => n + l.w, 0);
    let s = el.align === "center" ? (arc.length - total) / 2 : el.align === "right" ? arc.length - total : 0;
    // The apex (or the lowest point) sits at half the arc's length, mid-box.
    const start = Number(arc.d.split(" ")[2]);
    const cy = arc.up ? start + arc.radius * Math.cos(arc.sweep / 2) : start - arc.radius * Math.cos(arc.sweep / 2);
    for (const l of letters) {
      if (left-- <= 0) break;
      const mid = (s + l.w / 2 - arc.length / 2) / arc.radius;
      s += l.w;
      if (!l.text.trim()) continue;
      const angle = arc.up ? mid : -mid;
      const px = el.w / 2 + arc.radius * Math.sin(mid);
      const py = arc.up ? cy - arc.radius * Math.cos(mid) : cy + arc.radius * Math.cos(mid);
      ops.push({
        t: "text", text: l.text, width: l.w, font: l.font, spacing: 0, angle,
        x: px - (Math.cos(angle) * l.w) / 2, y: py - (Math.sin(angle) * l.w) / 2,
        ...effectPaint(el.effect, l.font.size, l.color),
        underline: el.underline || undefined, strike: el.strikethrough || undefined,
      });
    }
  });
  return ops;
}

/** Dashes grow with the stroke, so a thick outline does not close up. */
export function dashOf(style: "solid" | "dashed" | "dotted", width: number): Pick<Stroke, "dash" | "cap"> {
  if (style === "dashed") return { dash: [width * 3, width * 2], cap: "butt" };
  return style === "dotted" ? { dash: [0.01, width * 2], cap: "round" } : {};
}

function shapeOps(el: ShapeElement): Op[] {
  const stroke: Stroke | undefined = el.strokeWidth ? { color: el.stroke, width: el.strokeWidth, ...dashOf(el.strokeStyle, el.strokeWidth) } : undefined;
  if (el.shape === "rounded" || (el.shape === "rect" && el.cornerRadius > 0)) {
    // A CSS border sits inside the box, so the stroke is drawn half its width in.
    const i = el.strokeWidth / 2;
    return [{ t: "rect", x: i, y: i, w: Math.max(0, el.w - i * 2), h: Math.max(0, el.h - i * 2), r: Math.max(0, el.cornerRadius - i), fill: el.fill, stroke, shadow: el.shadow }];
  }
  return [{ t: "path", d: scalePath(shapePath(el.shape), el.w / 100, el.h / 100), box: [0, 0, el.w, el.h], fill: el.fill, stroke, shadow: el.shadow }];
}

/** Where a line runs inside its box, and which way it points at each end. */
export function linePath(el: LineElement): { d: string; start: [number, number, number]; end: [number, number, number] } {
  const y = el.h / 2;
  if (el.lineType === "curved") {
    const bend = el.h > 60 ? el.h / 2 : Math.min(60, el.w / 4);
    const a = Math.atan2(-bend, el.w / 2);
    return { d: `M0 ${y} Q${el.w / 2} ${y - bend} ${el.w} ${y}`, start: [0, y, a], end: [el.w, y, -a] };
  }
  if (el.lineType === "elbow" && el.h > el.strokeWidth * 2 + 4) {
    return { d: `M0 0 H${el.w / 2} V${el.h} H${el.w}`, start: [0, 0, 0], end: [el.w, el.h, 0] };
  }
  return { d: `M0 ${y} H${el.w}`, start: [0, y, 0], end: [el.w, y, 0] };
}

function lineOps(el: LineElement): Op[] {
  const { d, start, end } = linePath(el);
  const box: PathOp["box"] = [0, 0, el.w, el.h];
  const ops: Op[] = [{ t: "path", d, box, stroke: { color: el.stroke, width: el.strokeWidth, cap: "round", join: "round", ...dashOf(el.strokeStyle, el.strokeWidth) } }];
  const k = el.strokeWidth;
  const cap = (kind: LineElement["endCap"], [x, y, a]: [number, number, number], flip: number) => {
    if (kind === "none") return;
    const shape =
      kind === "arrow" ? "M-5 -5 L5 0 L-5 5 Z" :
      kind === "dot" ? "M-4 0 A4 4 0 1 1 4 0 A4 4 0 1 1 -4 0 Z" :
      kind === "square" ? "M-4 -4 H4 V4 H-4 Z" : "M0 -5 L5 0 L0 5 L-5 0 Z";
    const c = Math.cos(a) * k * flip, s = Math.sin(a) * k * flip;
    ops.push({ t: "group", m: [c, s, -s, c, x, y], opacity: 1, ops: [{ t: "path", d: shape, box: [-5, -5, 10, 10], fill: el.stroke }] });
  };
  cap(el.startCap, start, -1);
  cap(el.endCap, end, 1);
  return ops;
}

function vectorOps(el: VectorElement): Op[] {
  const ops = el.paths.map((p): Op => {
    const stroke = p.stroke ?? (p.fill === undefined ? el.color : undefined);
    const fill = p.fill === "none" ? undefined : p.fill;
    const width = p.strokeWidth ?? el.strokeWidth;
    return {
      t: "path", d: p.d, box: [0, 0, el.vw, el.vh], evenodd: p.evenodd,
      fill: fill === "currentColor" ? el.color : fill,
      stroke: stroke && stroke !== "none" && width ? { color: stroke === "currentColor" ? el.color : stroke, width, cap: "round", join: "round" } : undefined,
    };
  });
  return [{ t: "group", m: [el.w / el.vw, 0, 0, el.h / el.vh, 0, 0], opacity: 1, ops }];
}

const imageOp = (el: ImageElement, box: { w: number; h: number; r: number }): ImageOp => ({
  t: "image", src: el.src, x: 0, y: 0, w: box.w, h: box.h, r: box.r, fit: el.fit,
  ox: el.offsetX, oy: el.offsetY, crop: el.crop, filters: isNeutral(el.filters) ? undefined : el.filters,
});

const videoOp = (el: VideoElement): Op[] => [{
  t: "image", src: el.poster ?? "", video: el.id, x: 0, y: 0, w: el.w, h: el.h, r: el.cornerRadius, fit: el.fit,
  ox: 0.5, oy: 0.5, filters: isNeutral(el.filters) ? undefined : el.filters,
}];

/** Everything inside an element's box, in the box's own coordinates. */
export function elementOps(el: AnyElement, ctx: SceneContext): Op[] {
  switch (el.kind) {
    case "text": return textOps(el, ctx);
    case "shape": return shapeOps(el);
    case "line": return lineOps(el);
    case "vector": return vectorOps(el);
    case "table": return tableOps(el, ctx.measure);
    case "chart": return chartOps(el, ctx.measure);
    case "image": return [imageOp(el, { w: el.w, h: el.h, r: el.cornerRadius })];
    case "video": return videoOp(el);
    case "frame": {
      const child = ctx.childOf?.(el);
      const box = { w: el.w, h: el.h, r: 0 };
      return [{
        t: "group", m: [1, 0, 0, 1, 0, 0], opacity: 1,
        clip: el.clip
          ? scalePath(el.clip.d, el.w / el.clip.vw, el.h / el.clip.vh)
          : scalePath(shapePath(el.shape), el.w / 100, el.h / 100),
        ops: [child ? { ...imageOp(child, box), fit: "cover" } : { t: "rect", x: 0, y: 0, ...box, fill: el.fill }],
      }];
    }
    default: return [];
  }
}

/** Box space to page space: position, rotation and mirroring. */
export function elementMatrix(el: AnyElement): Mat {
  const a = (el.rotation * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const place: Mat = [c, s, -s, c, el.x + el.w / 2, el.y + el.h / 2];
  return multiply(place, [el.flipX ? -1 : 1, 0, 0, el.flipY ? -1 : 1, el.flipX ? el.w / 2 : -el.w / 2, el.flipY ? el.h / 2 : -el.h / 2]);
}

/** What an animation adds to an element or a page at one moment. */
export interface Motion {
  /** px, page space */
  dx: number;
  dy: number;
  scale: number;
  /** degrees */
  rotate: number;
  opacity: number;
  blur: number;
  /** visible part of the box: fractions cut from left, top, right, bottom */
  cut?: [number, number, number, number];
  /** 0..1 of the characters, for typing */
  reveal?: number;
}

export interface PageSceneOptions extends SceneContext {
  /** undefined = at rest */
  motionOf?: (el: AnyElement) => Motion | undefined;
  /** leave the background out, for a transparent PNG */
  transparent?: boolean;
}

export function pageOps(page: Page, size: { width: number; height: number }, opts: PageSceneOptions): Op[] {
  const byId = new Map(page.elements.map((e) => [e.id, e]));
  const framed = new Set(page.elements.flatMap((e) => (e.kind === "frame" && e.childId ? [e.childId] : [])));
  const ctx: SceneContext = {
    measure: opts.measure,
    childOf: (f) => { const c = f.childId ? byId.get(f.childId) : undefined; return c?.kind === "image" ? c : undefined; },
  };
  const ops: Op[] = [];
  if (!opts.transparent) ops.push({ t: "rect", x: 0, y: 0, w: size.width, h: size.height, r: 0, fill: page.background });
  for (const el of page.elements) {
    if (el.hidden || el.kind === "group" || framed.has(el.id)) continue;
    const mo = opts.motionOf?.(el);
    if (mo && mo.opacity <= 0) continue;
    const reveal = mo?.reveal !== undefined && el.kind === "text" ? Math.floor(mo.reveal * el.text.length + 1e-6) : undefined;
    let m = elementMatrix(el);
    if (mo) {
      const a = (mo.rotate * Math.PI) / 180, c = Math.cos(a) * mo.scale, s = Math.sin(a) * mo.scale;
      const cx = el.x + el.w / 2, cy = el.y + el.h / 2;
      // turn and grow about the element's own centre, then slide
      m = multiply([c, s, -s, c, cx - c * cx + s * cy + mo.dx, cy - s * cx - c * cy + mo.dy], m);
    }
    const cut = mo?.cut;
    // Room around the box so a wipe does not shave off shadows and line ends.
    const pad = Math.max(el.w, el.h) * 0.25;
    ops.push({
      t: "group", id: el.id, m, opacity: el.opacity * (mo?.opacity ?? 1), ops: elementOps(el, { ...ctx, reveal }),
      blur: mo?.blur || undefined,
      // On the outermost group: opacity isolates whatever is inside it.
      blend: el.kind === "vector" ? el.blend : undefined,
      clip: cut
        ? `M${-pad + cut[0] * (el.w + pad * 2)} ${-pad + cut[1] * (el.h + pad * 2)} H${el.w + pad - cut[2] * (el.w + pad * 2)} V${el.h + pad - cut[3] * (el.h + pad * 2)} H${-pad + cut[0] * (el.w + pad * 2)} Z`
        : undefined,
    });
  }
  return ops;
}

/** Every picture the ops need, so they can be fetched before drawing. */
export function sourcesIn(ops: Op[], into = new Set<string>()): Set<string> {
  for (const o of ops) {
    if (o.t === "image" && o.src) into.add(o.src);
    else if (o.t === "group") sourcesIn(o.ops, into);
  }
  return into;
}

export function fontsIn(ops: Op[], into = new Map<string, { font: FontSpec; text: string }>()) {
  for (const o of ops) {
    if (o.t === "text") {
      const k = `${o.font.family}|${o.font.weight}|${o.font.italic}`;
      const hit = into.get(k);
      if (hit) hit.text += o.text; else into.set(k, { font: o.font, text: o.text });
    } else if (o.t === "group") fontsIn(o.ops, into);
  }
  return into;
}
