import {
  makeLineBetween, makeShape, makeSticky, makeTable, makeText, rotatePt,
  type AnyElement, type LineElement, type Pt, type ShapeKind, type VectorElement,
} from "@open-canva/core";
import type { LineTool } from "@/store/editor";
import { toLocal } from "@/lib/links";

export interface ToolSettings { shapeTool: ShapeKind; lineTool: LineTool; stickyColor: string; font: string }

/** What a placing tool makes from a drag between two points of the page, or from one click. */
export function place(tool: string, a: Pt, b: Pt, click: boolean, even: boolean, page: { width: number; height: number }, set: ToolSettings): AnyElement | null {
  const unit = Math.min(page.width, page.height);
  let w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
  if (even && tool === "shape") w = h = Math.max(w, h);
  const x = b.x < a.x ? a.x - w : a.x, y = b.y < a.y ? a.y - h : a.y;

  if (tool === "sticky") return makeSticky(a.x, a.y, Math.max(120, Math.round(unit * 0.24)), set.stickyColor);
  if (tool === "text") {
    const t = makeText("body", a.x, a.y, set.font);
    return { ...t, text: "", fontSize: Math.max(8, Math.round(unit * 0.03)) };
  }
  if (tool === "shape") {
    const size = Math.round(unit * 0.2);
    const el = makeShape(set.shapeTool, a.x, a.y, size);
    return click ? el : { ...el, x, y, w: Math.max(4, w), h: Math.max(4, h) };
  }
  if (tool === "table") {
    if (click) { w = page.width * 0.5; h = page.height * 0.3; return makeTable(3, 3, a.x, a.y, w, h); }
    // about one column for every 180 px and a row for every 60, as a starting grid
    const cols = Math.min(8, Math.max(2, Math.round(w / 180))), rows = Math.min(12, Math.max(2, Math.round(h / 60)));
    return makeTable(rows, cols, x + w / 2, y + h / 2, Math.max(60, w), Math.max(40, h));
  }
  if (tool === "line") {
    const thick = Math.max(2, Math.round(unit / 270));
    const end = click ? { x: a.x + unit * 0.3, y: a.y } : even ? level(a, b) : b;
    const line = lineBetween(a, end, set.lineTool.type, thick);
    return { ...line, endCap: set.lineTool.arrow ? "arrow" : "none" };
  }
  return null;
}

/** Turn a line to the nearest 45°, keeping its length. */
export function level(a: Pt, b: Pt): Pt {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const turn = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) * (Math.PI / 4);
  return { x: a.x + Math.cos(turn) * len, y: a.y + Math.sin(turn) * len };
}

export function lineBetween(a: Pt, b: Pt, type: LineElement["lineType"], thick: number): LineElement {
  const line = makeLineBetween(a.x, a.y, b.x, b.y, thick);
  if (type === "straight") return { ...line, lineType: type };
  if (type === "curved") {
    // the bend needs height to sit in; the ends stay where they were put
    const h = Math.max(line.h, line.w * 0.4), mid = line.y + line.h / 2;
    return { ...line, lineType: type, h, y: mid - h / 2 };
  }
  // an elbow joins opposite corners of an upright box
  const w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
  return {
    ...line, lineType: type, rotation: 0, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
    w: Math.max(8, w), h: Math.max(8, h), flipX: b.x < a.x, flipY: b.y < a.y,
  };
}

/** The two ends of a straight or curved line, on the page. */
export function lineEnds(el: AnyElement): [Pt, Pt] {
  const c = { x: el.x + el.w / 2, y: el.y + el.h / 2 };
  const l = rotatePt({ x: el.x, y: c.y }, c, el.rotation), r = rotatePt({ x: el.x + el.w, y: c.y }, c, el.rotation);
  return el.flipX ? [r, l] : [l, r];
}

/** Move a line's ends, keeping everything else about it. */
export function withEnds(el: AnyElement, a: Pt, b: Pt): Partial<AnyElement> {
  const w = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
  const rotation = ((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 360) % 360;
  return {
    x: (a.x + b.x) / 2 - w / 2, y: (a.y + b.y) / 2 - el.h / 2, w, rotation,
    // turned to face the other way, a mirrored curve must be mirrored back to bend the same way
    ...(el.flipX ? { flipX: false, flipY: !el.flipY } : {}),
  };
}

let probe: CanvasRenderingContext2D | null = null;

/** Whether the way between two points crosses the ink itself, not just its box. */
export function strokeAt(el: VectorElement, from: Pt, to: Pt, slack: number): boolean {
  const a = toLocal(el, from), b = toLocal(el, to);
  if (Math.max(a.x, b.x) < -slack || Math.max(a.y, b.y) < -slack || Math.min(a.x, b.x) > el.w + slack || Math.min(a.y, b.y) > el.h + slack) return false;
  probe ??= document.createElement("canvas").getContext("2d");
  if (!probe) return true;
  const kx = el.vw / el.w, ky = el.vh / el.h;
  const width = (path: VectorElement["paths"][number]) => Math.max(slack * 2 * kx, path.strokeWidth ?? el.strokeWidth);
  // a quick drag jumps between events, so the whole way across is tested
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / slack));
  return el.paths.some((path) => {
    const shape = new Path2D(path.d);
    probe!.lineWidth = width(path);
    for (let i = 0; i <= steps; i++) {
      const x = (a.x + ((b.x - a.x) * i) / steps) * kx, y = (a.y + ((b.y - a.y) * i) / steps) * ky;
      if ((path.fill && path.fill !== "none" && probe!.isPointInPath(shape, x, y)) || probe!.isPointInStroke(shape, x, y)) return true;
    }
    return false;
  });
}

/** The type inside an element, scaled along with its box. */
export function scaledType(el: AnyElement, by: number): Partial<AnyElement> {
  const px = (n: number) => Math.max(4, Math.round(n * by * 10) / 10);
  if (el.kind === "text") {
    return {
      fontSize: px(el.fontSize),
      ...(el.spans?.some((s) => s.fontSize) ? { spans: el.spans.map((s) => (s.fontSize ? { ...s, fontSize: px(s.fontSize) } : s)) } : {}),
      ...(el.padding ? { padding: el.padding * by } : {}),
    };
  }
  if (el.kind === "table") return { fontSize: px(el.fontSize), padding: el.padding * by };
  if (el.kind === "chart") return { fontSize: px(el.fontSize) };
  return {};
}
