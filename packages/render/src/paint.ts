import { filterCss, gradientLine, isGradient, isNeutral, multiply, parseGradient, placeImage } from "@open-canva/core";
import type { GroupOp, ImageOp, Mat, Op, PathOp, Shadow, Stroke, TextOp } from "@open-canva/core";
import { applyMatrix, boxBlur, filterSteps } from "./filters.ts";
import { fontCss, hasLetterSpacing } from "./measure.ts";
import { DECORATION } from "./svg.ts";

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Drawable = ImageBitmap | HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas | VideoFrame;
export type ImageLookup = (src: string, video?: string) => Drawable | undefined;

export function makeCanvas(w: number, h: number): OffscreenCanvas | HTMLCanvasElement {
  const cw = Math.max(1, Math.round(w)), ch = Math.max(1, Math.round(h));
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(cw, ch);
  const c = document.createElement("canvas");
  c.width = cw; c.height = ch;
  return c;
}
export const context2d = (c: OffscreenCanvas | HTMLCanvasElement, opts?: CanvasRenderingContext2DSettings) =>
  c.getContext("2d", opts) as Ctx2D;

export function drawableSize(d: Drawable): { w: number; h: number } {
  if ("naturalWidth" in d) return { w: d.naturalWidth || d.width, h: d.naturalHeight || d.height };
  if ("videoWidth" in d) return { w: d.videoWidth, h: d.videoHeight };
  if ("displayWidth" in d) return { w: d.displayWidth, h: d.displayHeight };
  return { w: d.width, h: d.height };
}

const matOf = (c: Ctx2D): Mat => { const t = c.getTransform(); return [t.a, t.b, t.c, t.d, t.e, t.f]; };
const scaleOf = (m: Mat) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;

function roundRect(p: Path2D, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  if (k <= 0) { p.rect(x, y, w, h); return; }
  p.moveTo(x + k, y);
  p.arcTo(x + w, y, x + w, y + h, k); p.arcTo(x + w, y + h, x, y + h, k);
  p.arcTo(x, y + h, x, y, k); p.arcTo(x, y, x + w, y, k);
  p.closePath();
}

/** One colour laid down once: opacity can be folded into it without showing overlaps. */
function isFlat(ops: Op[]): boolean {
  const one = (o: Op): boolean =>
    o.t === "group" ? o.opacity === 1 && !o.blur && isFlat(o.ops) :
    o.t === "image" ? true :
    o.t === "text" ? !(o.fill && o.stroke) && !o.shadows?.length && !o.strike && !o.underline :
    !(o.fill && o.stroke);
  if (ops.length === 1) return one(ops[0]);
  return ops.every((o) => o.t === "text" && one(o));
}

/**
 * Draws ops on a 2D canvas, on the page or in a worker.
 * The canvas transform on entry maps page units to device pixels.
 */
export function paintOps(ctx: Ctx2D, ops: Op[], image: ImageLookup) {
  const layers: { canvas: OffscreenCanvas | HTMLCanvasElement; ctx: Ctx2D }[] = [];
  const canFilter = "filter" in ctx;

  const setFill = (c: Ctx2D, fill: string, box: PathOp["box"]) => {
    const g = isGradient(fill) ? parseGradient(fill) : null;
    if (!g) { c.fillStyle = "#000"; c.fillStyle = fill; return; }
    const [x, y, w, h] = box;
    const l = gradientLine(g.angle, w, h);
    const grad = g.type === "linear"
      ? c.createLinearGradient(x + l.x0, y + l.y0, x + l.x1, y + l.y1)
      : c.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, Math.max(1e-3, Math.hypot(w, h) / 2));
    for (const s of g.stops) {
      try { grad.addColorStop(Math.min(1, Math.max(0, s.at)), s.color); } catch { /* not a colour */ }
    }
    c.fillStyle = grad;
  };
  const setStroke = (c: Ctx2D, s: Stroke) => {
    c.strokeStyle = s.color;
    c.lineWidth = s.width;
    c.lineCap = s.cap ?? "butt";
    c.lineJoin = s.join ?? "miter";
    c.setLineDash(s.dash ?? []);
  };
  const shape = (c: Ctx2D, p: Path2D, fill: string | undefined, stroke: Stroke | undefined, box: PathOp["box"], evenodd = false) => {
    if (fill && fill !== "none" && fill !== "transparent") { setFill(c, fill, box); c.fill(p, evenodd ? "evenodd" : "nonzero"); }
    if (stroke && stroke.width > 0) { setStroke(c, stroke); c.stroke(p); }
  };
  // Drop shadow: canvas shadow is in device px, so scale blur and rotate the offset
  // by the live transform. ponytail: the (usually absent) stroke casts it too — coincides with the fill edge.
  const withShadow = (c: Ctx2D, sh: Shadow | undefined, draw: () => void) => {
    if (!sh || !sh.color || sh.color === "none") { draw(); return; }
    c.save();
    const m = matOf(c);
    c.shadowColor = sh.color;
    c.shadowBlur = sh.blur * scaleOf(m);
    c.shadowOffsetX = m[0] * sh.dx + m[2] * sh.dy;
    c.shadowOffsetY = m[1] * sh.dx + m[3] * sh.dy;
    draw();
    c.restore();
  };

  const glyphs = (c: Ctx2D, t: TextOp, mode: "fill" | "stroke", x: number, y: number) => {
    const put = (s: string, px: number) => (mode === "fill" ? c.fillText(s, px, y) : c.strokeText(s, px, y));
    // RTL (and complex) runs must stay whole so the shaper joins and orders them.
    if (!t.spacing || hasLetterSpacing(c) || t.rtl) { put(t.text, x); return; }
    let px = x;
    for (const ch of t.text) { put(ch, px); px += c.measureText(ch).width + t.spacing; }
  };
  const decorate = (c: Ctx2D, t: TextOp, x: number, y: number) => {
    const s = t.font.size;
    if (t.underline) c.fillRect(x, y + DECORATION.underline * s, t.width, DECORATION.weight * s);
    if (t.strike) c.fillRect(x, y + DECORATION.strike * s, t.width, DECORATION.weight * s);
  };
  const text = (c: Ctx2D, t: TextOp) => {
    c.save();
    if (t.angle) { c.translate(t.x, t.y); c.rotate(t.angle); c.translate(-t.x, -t.y); }
    c.font = fontCss(t.font);
    c.textBaseline = "alphabetic";
    c.textAlign = "left";
    c.direction = t.rtl ? "rtl" : "ltr";
    if (hasLetterSpacing(c)) c.letterSpacing = `${t.spacing}px`;
    for (const s of [...(t.shadows ?? [])].reverse()) {
      if (s.blur <= 0) {
        c.fillStyle = s.color;
        glyphs(c, t, "fill", t.x + s.dx, t.y + s.dy);
        decorate(c, t, t.x + s.dx, t.y + s.dy);
        continue;
      }
      // Shadows are measured in device pixels whatever the transform says, and
      // only the shadow is wanted, so the letters themselves go off the canvas.
      const m = matOf(c), away = c.canvas.width + 20_000;
      c.save();
      c.setTransform(m[0], m[1], m[2], m[3], m[4] - away, m[5]);
      c.fillStyle = "#000";
      c.shadowColor = s.color;
      c.shadowBlur = s.blur * scaleOf(m);
      c.shadowOffsetX = away + m[0] * s.dx + m[2] * s.dy;
      c.shadowOffsetY = m[1] * s.dx + m[3] * s.dy;
      glyphs(c, t, "fill", t.x, t.y);
      c.restore();
    }
    if (t.stroke) { setStroke(c, t.stroke); glyphs(c, t, "stroke", t.x, t.y); }
    if (t.fill) { c.fillStyle = t.fill; glyphs(c, t, "fill", t.x, t.y); }
    c.fillStyle = t.fill ?? t.stroke?.color ?? "#000";
    decorate(c, t, t.x, t.y);
    c.restore();
  };

  const picture = (c: Ctx2D, op: ImageOp) => {
    const src = image(op.src, op.video);
    c.save();
    const clip = new Path2D();
    roundRect(clip, op.x, op.y, op.w, op.h, op.r);
    if (!src) { c.fillStyle = "#e5e7eb"; c.fill(clip); c.restore(); return; }
    const size = drawableSize(src);
    if (!size.w || !size.h) { c.restore(); return; }
    const p = placeImage(size.w, size.h, op);
    if (op.r > 0) c.clip(clip);
    c.imageSmoothingQuality = "high";
    const f = op.filters && !isNeutral(op.filters) ? op.filters : undefined;
    if (!f) c.drawImage(src, p.sx, p.sy, p.sw, p.sh, p.x, p.y, p.w, p.h);
    else if (canFilter) {
      if (f.blur) {
        // Blur reaches past the crop, so draw the whole picture under a clip.
        const r = new Path2D(); r.rect(p.x, p.y, p.w, p.h); c.clip(r);
        const kx = p.w / p.sw, ky = p.h / p.sh;
        c.filter = filterCss(f, scaleOf(matOf(c)));
        c.drawImage(src, p.x - p.sx * kx, p.y - p.sy * ky, size.w * kx, size.h * ky);
      } else {
        c.filter = filterCss(f);
        c.drawImage(src, p.sx, p.sy, p.sw, p.sh, p.x, p.y, p.w, p.h);
      }
      c.filter = "none";
    } else {
      const k = Math.min(1, 2400 / Math.max(p.sw, p.sh), scaleOf(matOf(c)) * (p.w / p.sw));
      const tw = Math.max(1, Math.round(p.sw * k)), th = Math.max(1, Math.round(p.sh * k));
      const tmp = makeCanvas(tw, th), tc = context2d(tmp, { willReadFrequently: true });
      tc.drawImage(src, p.sx, p.sy, p.sw, p.sh, 0, 0, tw, th);
      const data = tc.getImageData(0, 0, tw, th);
      for (const s of filterSteps(f)) {
        if ("blur" in s) boxBlur(data.data, tw, th, s.blur * (tw / p.w)); else applyMatrix(data.data, s.matrix);
      }
      tc.putImageData(data, 0, 0);
      c.drawImage(tmp, p.x, p.y, p.w, p.h);
    }
    c.restore();
  };

  const group = (c: Ctx2D, g: GroupOp, depth: number) => {
    if (g.opacity <= 0) return;
    c.save();
    c.transform(...g.m);
    if (g.clip !== undefined) c.clip(new Path2D(g.clip));
    const layered = !!g.blur || ((g.opacity < 1 || !!g.blend) && !isFlat(g.ops));
    if (!layered) {
      c.globalAlpha *= g.opacity;
      if (g.blend) c.globalCompositeOperation = g.blend;
      run(c, g.ops, depth);
      c.restore();
      return;
    }
    const { width, height } = c.canvas;
    let layer = layers[depth];
    if (!layer) {
      const canvas = makeCanvas(width, height);
      layer = layers[depth] = { canvas, ctx: context2d(canvas) };
    }
    const l = layer.ctx, m = matOf(c);
    l.save();
    l.setTransform(1, 0, 0, 1, 0, 0);
    l.clearRect(0, 0, width, height);
    l.setTransform(...m);
    run(l, g.ops, depth + 1);
    l.restore();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha *= g.opacity;
    if (g.blend) c.globalCompositeOperation = g.blend;
    const blur = (g.blur ?? 0) * scaleOf(m);
    if (blur && canFilter) c.filter = `blur(${blur.toFixed(2)}px)`;
    c.drawImage(layer.canvas, 0, 0);
    if (blur && canFilter) c.filter = "none";
    c.restore();
  };

  const run = (c: Ctx2D, list: Op[], depth: number) => {
    for (const op of list) {
      switch (op.t) {
        case "group": group(c, op, depth); break;
        case "rect": {
          const p = new Path2D();
          roundRect(p, op.x, op.y, op.w, op.h, op.r);
          withShadow(c, op.shadow, () => shape(c, p, op.fill, op.stroke, [op.x, op.y, op.w, op.h]));
          break;
        }
        case "path": withShadow(c, op.shadow, () => shape(c, new Path2D(op.d), op.fill, op.stroke, op.box, op.evenodd)); break;
        case "text": text(c, op); break;
        case "image": picture(c, op); break;
      }
    }
  };
  ctx.save();
  run(ctx, ops, 0);
  ctx.restore();
}

/** Ops moved into another space, e.g. a page placed inside a bleed. */
export const placed = (ops: Op[], m: Mat): Op[] => [{ t: "group", m: multiply(m, [1, 0, 0, 1, 0, 0]), opacity: 1, ops }];
