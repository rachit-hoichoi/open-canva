import type { AnyElement, Box } from "../model/types.ts";

export const rad = (deg: number) => (deg * Math.PI) / 180;
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export interface Pt { x: number; y: number }

/** Rotate p about origin o by deg. */
export function rotatePt(p: Pt, o: Pt, deg: number): Pt {
  if (!deg) return p;
  const a = rad(deg), c = Math.cos(a), s = Math.sin(a);
  const dx = p.x - o.x, dy = p.y - o.y;
  return { x: o.x + dx * c - dy * s, y: o.y + dx * s + dy * c };
}

export const centerOf = (b: Box): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** The four corners of a (possibly rotated) box, in design space. */
export function cornersOf(b: Box): Pt[] {
  const o = centerOf(b);
  return [
    { x: b.x, y: b.y },
    { x: b.x + b.w, y: b.y },
    { x: b.x + b.w, y: b.y + b.h },
    { x: b.x, y: b.y + b.h },
  ].map((p) => rotatePt(p, o, b.rotation));
}

/** Axis-aligned bounds of a rotated box. */
export function aabb(b: Box): { x: number; y: number; w: number; h: number } {
  const cs = cornersOf(b);
  const xs = cs.map((c) => c.x), ys = cs.map((c) => c.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Union bounds of several elements. */
export function unionBox(els: AnyElement[]): Box | null {
  if (!els.length) return null;
  const bs = els.map(aabb);
  const x = Math.min(...bs.map((b) => b.x));
  const y = Math.min(...bs.map((b) => b.y));
  const x2 = Math.max(...bs.map((b) => b.x + b.w));
  const y2 = Math.max(...bs.map((b) => b.y + b.h));
  return { x, y, w: x2 - x, h: y2 - y, rotation: 0 };
}

/** Hit test honouring rotation: un-rotate the point, then test the plain rect. */
export function hitTest(b: Box, p: Pt): boolean {
  const o = centerOf(b);
  const q = rotatePt(p, o, -b.rotation);
  return q.x >= b.x && q.x <= b.x + b.w && q.y >= b.y && q.y <= b.y + b.h;
}

export type HandleId =
  | "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "rotate";

/**
 * Handle positions in design space.
 * Corner handles are drawn as 12px circles over a 32px hit area; side handles
 * as 26×16 pills — matching the measured Canva geometry (UX-SPEC §4).
 */
export function handlePositions(b: Box, rotateOffset = 46): Record<HandleId, Pt> {
  const o = centerOf(b);
  const r = (x: number, y: number) => rotatePt({ x, y }, o, b.rotation);
  const { x, y, w, h } = b;
  return {
    nw: r(x, y),
    n: r(x + w / 2, y),
    ne: r(x + w, y),
    e: r(x + w, y + h / 2),
    se: r(x + w, y + h),
    s: r(x + w / 2, y + h),
    sw: r(x, y + h),
    w: r(x, y + h / 2),
    // rotate handle sits 46 screen px below the bottom edge (observed); the
    // caller passes 46 / zoom so it stays clear of the bottom handle when zoomed out
    rotate: r(x + w / 2, y + h + rotateOffset),
  };
}

export const CURSOR_FOR: Record<HandleId, string> = {
  nw: "nwse-resize", se: "nwse-resize",
  ne: "nesw-resize", sw: "nesw-resize",
  n: "ns-resize", s: "ns-resize",
  e: "ew-resize", w: "ew-resize",
  rotate: "grab",
};

/**
 * Resize a box by dragging `handle` to point `p` (design space).
 *
 * Works in the box's local frame so rotation is handled correctly: the drag
 * point is un-rotated, the edges move, then the box is re-centred so the
 * opposite edge/corner stays visually fixed.
 */
export function resizeBox(
  b: Box,
  handle: HandleId,
  p: Pt,
  opts: { proportional?: boolean; fromCenter?: boolean; min?: number } = {},
): Box {
  const min = opts.min ?? 8;
  const o = centerOf(b);
  const local = rotatePt(p, o, -b.rotation);

  let { x, y, w, h } = b;
  let left = x, top = y, right = x + w, bottom = y + h;

  if (handle.includes("w")) left = local.x;
  if (handle.includes("e")) right = local.x;
  if (handle.includes("n")) top = local.y;
  if (handle.includes("s")) bottom = local.y;

  if (opts.fromCenter) {
    // Alt-drag: grow symmetrically about the centre.
    const cx = x + w / 2, cy = y + h / 2;
    if (handle.includes("w")) right = cx + (cx - left);
    if (handle.includes("e")) left = cx - (right - cx);
    if (handle.includes("n")) bottom = cy + (cy - top);
    if (handle.includes("s")) top = cy - (bottom - cy);
  }

  let nw = Math.max(min, right - left);
  let nh = Math.max(min, bottom - top);

  if (opts.proportional && w > 0 && h > 0) {
    const ar = w / h;
    // corner handles scale both axes; drive by the larger relative change
    if (handle.length === 2) {
      if (nw / w > nh / h) nh = nw / ar; else nw = nh * ar;
    } else if (handle === "e" || handle === "w") {
      nh = nw / ar;
    } else {
      nw = nh * ar;
    }
  }

  // Re-anchor so the grabbed corner's opposite stays put.
  let nx = handle.includes("w") ? right - nw : left;
  let ny = handle.includes("n") ? bottom - nh : top;
  if (opts.fromCenter) {
    nx = x + w / 2 - nw / 2;
    ny = y + h / 2 - nh / 2;
  }

  const nb: Box = { x: nx, y: ny, w: nw, h: nh, rotation: b.rotation };
  if (!b.rotation || opts.fromCenter) return nb;

  /*
   * Rotation fix-up.
   *
   * All the arithmetic above happened in the box's LOCAL (un-rotated) frame.
   * A rotated box is drawn by rotating about its own centre, and resizing
   * moves that centre — so the anchor point (the edge or corner opposite the
   * one being dragged) drifts unless we compensate.
   *
   * The correct compensation is to pin the ANCHOR, not the centre: work out
   * where the anchor sits in design space before and after, and translate the
   * new box by the difference. The previous version compared a local-frame
   * point against its own rotation about the OLD centre, which is not the
   * anchor and grew the box as it drifted.
   */
  const anchorLocal = (box: Box): Pt => {
    // local coords of the point that must not move
    const ax = handle.includes("w") ? box.x + box.w : handle.includes("e") ? box.x : box.x + box.w / 2;
    const ay = handle.includes("n") ? box.y + box.h : handle.includes("s") ? box.y : box.y + box.h / 2;
    return { x: ax, y: ay };
  };

  // where the anchor is now, in design space (rotate about the OLD centre)
  const anchorBefore = rotatePt(anchorLocal(b), o, b.rotation);
  // where it would land with the new box (rotate about the NEW centre)
  const newCentre = centerOf(nb);
  const anchorAfter = rotatePt(anchorLocal(nb), newCentre, b.rotation);

  nb.x += anchorBefore.x - anchorAfter.x;
  nb.y += anchorBefore.y - anchorAfter.y;
  return nb;
}

/**
 * Multi-select resize: map each START box from the `from` union into `to`.
 * Always pass the boxes captured when the drag began; scaling the live
 * elements again on every pointermove compounds the factor.
 */
export function scaleInto<T extends Box & { id: string }>(
  els: T[], from: Box, to: Box,
): { id: string; x: number; y: number; w: number; h: number }[] {
  const fx = to.w / from.w, fy = to.h / from.h;
  return els.map((e) => ({
    id: e.id,
    x: to.x + (e.x - from.x) * fx,
    y: to.y + (e.y - from.y) * fy,
    w: e.w * fx,
    h: e.h * fy,
  }));
}

/** Multi-select rotate: turn the elements as one body about `c` by `delta` degrees. */
export function rotateAbout<T extends Box & { id: string }>(
  els: T[], c: Pt, delta: number,
): { id: string; x: number; y: number; rotation: number }[] {
  return els.map((e) => {
    const n = rotatePt(centerOf(e), c, delta);
    return { id: e.id, x: n.x - e.w / 2, y: n.y - e.h / 2, rotation: (((e.rotation + delta) % 360) + 360) % 360 };
  });
}

/** Angle in degrees from box centre to point, with 0 = up. */
export function angleTo(center: Pt, p: Pt): number {
  return (Math.atan2(p.y - center.y, p.x - center.x) * 180) / Math.PI + 90;
}

// ───────────────────────── snapping ─────────────────────────

export interface Guide {
  axis: "x" | "y";
  /** design-space coordinate of the line */
  at: number;
  /** span to draw, design space */
  from: number;
  to: number;
}

export interface SnapResult { dx: number; dy: number; guides: Guide[] }

/**
 * Snap a moving box against the page edges/centre and the other elements'
 * edges/centres.
 *
 * `threshold` is in DESIGN px and should be passed as `SNAP_PX / zoom` so the
 * pull feels constant on screen regardless of zoom.
 *
 * SNAP_PX = 5 is MEASURED, not guessed: on live Canva an element snapped to
 * page centre at offsets up to 5 screen px and moved freely from 6 px, and the
 * figure was identical at 55% and 28% zoom — so the tolerance is screen-space,
 * which is exactly why we divide by zoom here. (UX-SPEC §4, evidence E-07.)
 */
export function computeSnap(
  moving: { x: number; y: number; w: number; h: number },
  others: AnyElement[],
  page: { w: number; h: number },
  threshold: number,
): SnapResult {
  const mx = [moving.x, moving.x + moving.w / 2, moving.x + moving.w];
  const my = [moving.y, moving.y + moving.h / 2, moving.y + moving.h];

  const targetsX: number[] = [0, page.w / 2, page.w];
  const targetsY: number[] = [0, page.h / 2, page.h];
  for (const e of others) {
    const b = aabb(e);
    targetsX.push(b.x, b.x + b.w / 2, b.x + b.w);
    targetsY.push(b.y, b.y + b.h / 2, b.y + b.h);
  }

  let bestX: { d: number; at: number } | null = null;
  let bestY: { d: number; at: number } | null = null;

  for (const t of targetsX) {
    for (const m of mx) {
      const d = t - m;
      if (Math.abs(d) <= threshold && (!bestX || Math.abs(d) < Math.abs(bestX.d))) bestX = { d, at: t };
    }
  }
  for (const t of targetsY) {
    for (const m of my) {
      const d = t - m;
      if (Math.abs(d) <= threshold && (!bestY || Math.abs(d) < Math.abs(bestY.d))) bestY = { d, at: t };
    }
  }

  const guides: Guide[] = [];
  if (bestX) guides.push({ axis: "x", at: bestX.at, from: 0, to: page.h });
  if (bestY) guides.push({ axis: "y", at: bestY.at, from: 0, to: page.w });

  return { dx: bestX?.d ?? 0, dy: bestY?.d ?? 0, guides };
}

/** Screen-space snap distance; see note above. */
/** Screen-space snap tolerance, measured on live Canva. See computeSnap. */
export const SNAP_PX = 5;

/** Rotation snaps to 15° steps while Shift is held. */
export const ROTATE_STEP = 15;
